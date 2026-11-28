import type { DRepVotingRecordTotals } from 'src/common/drep-votes.types';

// Closure eligibility intentionally matches #303. List eligibility also spans
// earlier registration periods when the action was still open during retirement.
export const DREP_VOTES_SQL = `
WITH lifecycle AS (
  SELECT event_type, epoch, slot, id, timestamp,
         LEAD(timestamp) OVER (ORDER BY epoch, slot, id) AS next_time
    FROM drep_timeline_event
   WHERE drep_id = ANY($1::text[]) AND event_type IN ('registration','retirement')
), latest_votes AS (
  SELECT DISTINCT ON (proposal_id) * FROM proposal_votes
   WHERE voter = ANY($1::text[]) AND LOWER(voter_role)='drep'
     AND LOWER(vote) IN ('yes','no','abstain')
   ORDER BY proposal_id, block_slot DESC NULLS LAST, tx_index DESC NULLS LAST,
            block_time DESC NULLS LAST, id DESC
), record AS (
  SELECT p.*, v.vote, v.tx_hash AS vote_tx_hash, v.block_time AS vote_time,
         v.vote_epoch, v.anchor_url, v.anchor_hash,
         LEAST(p.ratified_epoch,p.dropped_epoch,p.expired_epoch) AS closed_epoch,
         (SELECT l.event_type FROM lifecycle l
           WHERE l.epoch <= LEAST(p.ratified_epoch,p.dropped_epoch,p.expired_epoch)
           ORDER BY l.epoch DESC,l.slot DESC,l.id DESC LIMIT 1)='registration' AS closed_eligible,
         CASE WHEN p.enacted_epoch IS NOT NULL THEN 'enacted'
              WHEN p.ratified_epoch IS NOT NULL THEN 'ratified'
              WHEN p.dropped_epoch IS NOT NULL THEN 'dropped'
              WHEN p.expired_epoch IS NOT NULL THEN 'expired'
              WHEN p.expiration_epoch IS NOT NULL AND p.expiration_epoch >= $7::integer THEN 'voting_open'
              ELSE 'unknown' END AS status,
         CASE WHEN v.proposal_id IS NOT NULL THEN v.block_time ELSE p.block_time END AS order_time
    FROM proposals p LEFT JOIN latest_votes v ON v.proposal_id=p.id
), eligible AS (
  SELECT r.* FROM record r
   WHERE r.vote IS NOT NULL OR r.closed_eligible OR EXISTS (
     SELECT 1 FROM lifecycle l WHERE l.event_type='registration'
      AND r.block_time IS NOT NULL
      AND (l.next_time IS NULL OR r.block_time < l.next_time)
      AND (COALESCE(r.closed_epoch,r.expiration_epoch) IS NULL OR l.epoch <= COALESCE(r.closed_epoch,r.expiration_epoch))
   )
), filtered AS (
  SELECT * FROM eligible
   WHERE ($2::text IS NULL OR COALESCE(LOWER(vote),'did_not_vote')=$2)
     AND ($3::text IS NULL OR governance_type=$3)
     AND ($4::text IS NULL OR status=$4)
), page AS (
  SELECT * FROM filtered ORDER BY order_time DESC NULLS LAST,id ASC
   LIMIT $5::integer OFFSET $6::bigint
), totals AS (
  SELECT COUNT(*) FILTER (WHERE LOWER(vote)='yes')::integer AS yes,
         COUNT(*) FILTER (WHERE LOWER(vote)='no')::integer AS no,
         COUNT(*) FILTER (WHERE LOWER(vote)='abstain')::integer AS abstain,
         COUNT(*) FILTER (WHERE vote IS NULL)::integer AS "didNotVote",
         COUNT(vote)::integer AS votes, COUNT(*)::integer AS actions
    FROM eligible WHERE closed_eligible
)
SELECT (SELECT COUNT(*)::integer FROM filtered) AS total_items,
       (SELECT CASE WHEN EXISTS(SELECT 1 FROM lifecycle WHERE event_type='registration') THEN ROW_TO_JSON(t) ELSE NULL END FROM totals t) AS totals,
       (SELECT MIN(epoch) FROM lifecycle WHERE event_type='registration') AS registration_epoch,
       COALESCE((SELECT JSON_AGG(row ORDER BY order_time DESC NULLS LAST,id ASC) FROM (
         SELECT page.*, m.json_metadata->'body'->>'title' AS title,
                m.json_metadata->'body'->>'abstract' AS abstract,
                m.json_metadata->'body'->>'rationale' AS proposal_rationale,
                m.hash AS proposal_anchor_hash,
                COALESCE((SELECT SUM(des.amount_lovelace)/1000000.0
                  FROM drep_epoch_stake des WHERE des.active=true
                   AND des.drep_id != 'drep_always_abstain'
                   AND des.epoch_no=(SELECT MAX(epoch_no) FROM drep_epoch_stake
                     WHERE epoch_no <= COALESCE(page.expiration_epoch,9999))),0) AS drep_total_active_stake,
                COALESCE(t.drep_yes_count,0) AS drep_yes_count,
                COALESCE(t.drep_no_count,0) AS drep_no_count,
                COALESCE(t.drep_abstain_count,0) AS drep_abstain_count,
                COALESCE(t.drep_yes_stake,0) AS drep_yes_stake,
                COALESCE(t.drep_no_stake,0) AS drep_no_stake,
                COALESCE(t.drep_abstain_stake,0) AS drep_abstain_stake,
                COALESCE(t.cc_yes_count,0) AS cc_yes_count,
                COALESCE(t.cc_no_count,0) AS cc_no_count,
                COALESCE(t.cc_abstain_count,0) AS cc_abstain_count
           FROM page LEFT JOIN proposal_metadata m ON m.proposal_id=page.id
           LEFT JOIN LATERAL (
             SELECT COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='yes')::integer AS drep_yes_count,
                    COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='no')::integer AS drep_no_count,
                    COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='abstain')::integer AS drep_abstain_count,
                    COALESCE(SUM(d.voting_power_ada) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='yes'),0) AS drep_yes_stake,
                    COALESCE(SUM(d.voting_power_ada) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='no'),0) AS drep_no_stake,
                    COALESCE(SUM(d.voting_power_ada) FILTER (WHERE LOWER(pv.voter_role)='drep' AND LOWER(pv.vote)='abstain'),0) AS drep_abstain_stake,
                    COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='constitutional_committee' AND LOWER(pv.vote)='yes')::integer AS cc_yes_count,
                    COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='constitutional_committee' AND LOWER(pv.vote)='no')::integer AS cc_no_count,
                    COUNT(*) FILTER (WHERE LOWER(pv.voter_role)='constitutional_committee' AND LOWER(pv.vote)='abstain')::integer AS cc_abstain_count
               FROM proposal_votes pv LEFT JOIN dreps d ON d.drep_id=pv.voter
              WHERE pv.proposal_id=page.id
           ) t ON true
       ) row), '[]'::json) AS rows`;

export interface DRepVoteRow {
  id: string;
  tx_hash: string;
  cert_index: number;
  vote: string | null;
  vote_tx_hash: string | null;
  vote_time: string | null;
  vote_epoch: number | null;
  anchor_url: string | null;
  anchor_hash: string | null;
  governance_type: string | null;
  status: string;
  expiration_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
  title: string | null;
  abstract: string | null;
  proposal_rationale: string | null;
  proposal_anchor_hash: string | null;
  drep_yes_count: number;
  drep_no_count: number;
  drep_abstain_count: number;
  drep_yes_stake: number;
  drep_no_stake: number;
  drep_abstain_stake: number;
  drep_total_active_stake: number;
  cc_yes_count: number;
  cc_no_count: number;
  cc_abstain_count: number;
}
export interface DRepVotesQueryResult {
  rows: DRepVoteRow[];
  total_items: number;
  totals: DRepVotingRecordTotals | null;
  registration_epoch: number | null;
}

const knownTypes = new Set([
  'hard_fork_initiation',
  'new_committee',
  'new_constitution',
  'info_action',
  'no_confidence',
  'parameter_change',
  'treasury_withdrawals',
]);

export function mapDRepVote(row: DRepVoteRow) {
  const type = knownTypes.has(row.governance_type) ? row.governance_type : null;
  return {
    tx_hash: row.tx_hash,
    proposal_tx_hash: row.tx_hash,
    gov_action_proposal_index: row.cert_index,
    vote_tx_hash: row.vote_tx_hash,
    vote: row.vote
      ? row.vote[0].toUpperCase() + row.vote.slice(1).toLowerCase()
      : 'Did not vote',
    proposal_id: row.id,
    gov_action_proposal_id: row.id,
    gov_action_hash: row.proposal_anchor_hash,
    time_voted: row.vote_time ? new Date(row.vote_time).toISOString() : null,
    epoch_no: row.vote_time ? row.vote_epoch : null,
    rationale:
      row.vote && row.anchor_url && row.anchor_hash
        ? { url: row.anchor_url, hash: row.anchor_hash }
        : null,
    type,
    governance_type: type,
    description: { tag: type },
    status: row.status,
    expiration_epoch: row.expiration_epoch,
    ratified_epoch: row.ratified_epoch,
    enacted_epoch: row.enacted_epoch,
    dropped_epoch: row.dropped_epoch,
    expired_epoch: row.expired_epoch,
    drep_yes_count: row.drep_yes_count,
    drep_no_count: row.drep_no_count,
    drep_abstain_count: row.drep_abstain_count,
    drep_yes_stake: Number(row.drep_yes_stake),
    drep_no_stake: Number(row.drep_no_stake),
    drep_abstain_stake: Number(row.drep_abstain_stake),
    drep_total_active_stake: Number(row.drep_total_active_stake),
    cc_yes_count: row.cc_yes_count,
    cc_no_count: row.cc_no_count,
    cc_abstain_count: row.cc_abstain_count,
    proposal: {
      title: row.title,
      abstract: row.abstract,
      rationale: row.proposal_rationale,
      type,
      anchorHash: row.proposal_anchor_hash,
      txHash: row.tx_hash,
    },
  };
}
