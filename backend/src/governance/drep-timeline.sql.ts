import { STAKE_CHANGE_SOURCE_SQL } from './delegator-stake.sql';
import { ACTIVITY_EPOCH_DURATION_MS } from '../activity/activity.types';
import { timelineVotesSql, timelineNotesSql } from './timeline.queries';

const historicalAmount = `CASE WHEN e.metadata->>'total_stake' ~ '^\\d+$' THEN e.metadata->>'total_stake' ELSE NULL END`;
const name = (alias: string) =>
  `COALESCE(${alias}.metadata->'json_metadata'->'body'->'givenName'->>'@value',${alias}.metadata->'json_metadata'->'body'->>'givenName')`;
const target = (id: string, known: string) => `CASE
  WHEN NOT COALESCE((${known}),false) THEN jsonb_build_object('kind','unknown')
  WHEN ${id} IS NULL OR ${id}='' THEN jsonb_build_object('kind','none')
  WHEN ${id}='drep_always_abstain' THEN jsonb_build_object('kind','always_abstain','id',${id})
  WHEN ${id}='drep_always_no_confidence' THEN jsonb_build_object('kind','always_no_confidence','id',${id})
  ELSE jsonb_build_object('kind','drep','id',${id},'name',(SELECT ${name('d')} FROM dreps d WHERE d.drep_id=${id})) END`;
const previous = `COALESCE(e.previous_drep,e.metadata->>'previous_drep',prior.drep_id)`;
const next = `e.metadata->>'target_drep'`;
/** Chain-source hashes; site claims are read separately with null chain references. */
const eventTxHash = `NULLIF(e.tx_hash,'')`;
/** Legacy snapshot departures are observations, never dated ledger events (#445). */
const notSnapshotObservation = `COALESCE(e.tx_hash,'') NOT LIKE 'synthetic-undelegation-%'`;

/** Common canonical sources for counts and pages. All seven parameters are server-resolved. */
export function timelineRecordSql(): string {
  const votes = timelineVotesSql(
    `v.voter=ANY($1::text[]) AND LOWER(v.voter_role)='drep' AND LOWER(v.vote) IN ('yes','no','abstain')`,
  );
  const notes = timelineNotesSql(
    `n."deletedAt" IS NULL AND n.visibility=ANY($2::text[]) AND EXISTS(SELECT 1 FROM signature s WHERE s."drepId"=n."drepId" AND (s."voterId"=ANY($1::text[]) OR s.drep_bech32=ANY($1::text[])))`,
    false,
    `n.id,n.title,n.visibility,n."createdAt",LEFT(REGEXP_REPLACE(n.content,'<[^>]*>','','g'),280) AS preview`,
  );
  return `WITH vote_source AS (${votes}), latest_votes AS (
    SELECT DISTINCT ON (proposal_id) * FROM vote_source
     ORDER BY proposal_id,block_slot DESC NULLS LAST,tx_index DESC NULLS LAST,block_time DESC,id DESC
  ), source_events AS NOT MATERIALIZED (
    SELECT 'vote-'||v.id AS id,COALESCE(v.vote_epoch,FLOOR((EXTRACT(EPOCH FROM v.block_time)*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer) AS epoch,
      v.block_time AS timestamp,'voting_activity'::text AS filter,
      jsonb_build_object('id','vote-'||v.id,'type','voting_activity','eventType','vote','origin','chain',
        'timestamp',v.block_time,'epochNo',COALESCE(v.vote_epoch,FLOOR((EXTRACT(EPOCH FROM v.block_time)*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer),
        'epoch',v.vote_epoch,'txHash',v.tx_hash,'time_voted',v.block_time,'vote',INITCAP(v.vote),
        'gov_action_proposal_id',v.proposal_id,'governance_type',v.governance_type,
        'rationale',CASE WHEN v.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',v.anchor_url,'hash',v.anchor_hash) END,
        'govActionHash',v.proposal_anchor_hash,
        'action',jsonb_build_object('id',v.proposal_id,'type',v.governance_type,'title',v.title,'status',
          CASE WHEN v.enacted_epoch IS NOT NULL THEN 'enacted' WHEN v.ratified_epoch IS NOT NULL THEN 'ratified'
          WHEN v.dropped_epoch IS NOT NULL THEN 'dropped' WHEN v.expired_epoch IS NOT NULL THEN 'expired'
          WHEN v.expiration_epoch >= $4::integer THEN 'voting_open' ELSE 'unknown' END),
        'proposal',jsonb_build_object('title',v.title,'abstract',v.abstract,'type',v.governance_type,'txHash',v.proposal_tx_hash),
        'expiration_epoch',v.expiration_epoch,'ratified_epoch',v.ratified_epoch,'enacted_epoch',v.enacted_epoch,'dropped_epoch',v.dropped_epoch,'expired_epoch',v.expired_epoch) AS entry
      FROM latest_votes v WHERE NOT $6::boolean AND v.block_time IS NOT NULL
    UNION ALL
    SELECT 'event-'||e.id,e.epoch,e.timestamp,
      CASE WHEN e.event_type IN ('delegation','undelegation') THEN 'delegation' ELSE 'profile' END,
      jsonb_build_object('id','event-'||e.id,'type',e.event_type,'eventType',e.event_type,'origin','chain',
        'timestamp',e.timestamp,'epochNo',e.epoch,'epoch',e.epoch,'txHash',${eventTxHash},'tx_hash',${eventTxHash},
        'stake_address',COALESCE(e.stake_address,e.metadata->>'stake_address'),'total_stake',${historicalAmount},
        'added_power',e.event_type='delegation','delegation_epoch',e.epoch,
        'previous_drep',${previous},'current_drep',CASE WHEN e.event_type='undelegation' THEN ${next} ELSE e.drep_id END,
        'from',${target(previous, `${previous} IS NOT NULL OR e.metadata->>'first_delegation'='true'`)},
        'to',${target(next, `e.metadata ? 'target_drep'`)})
      FROM drep_timeline_event e
      -- Only a delegation without a recorded previous target looks one up, through
      -- the (stake_address, timestamp) index; the count path runs this per row.
      LEFT JOIN LATERAL (SELECT h.drep_id FROM drep_timeline_event h
        WHERE e.event_type='delegation' AND e.previous_drep IS NULL AND e.metadata->>'previous_drep' IS NULL
          AND h.stake_address=COALESCE(e.stake_address,e.metadata->>'stake_address') AND h.event_type='delegation'
          AND (h.timestamp,h.slot,h.id)<(e.timestamp,e.slot,e.id)
        ORDER BY h.timestamp DESC,h.slot DESC,h.id DESC LIMIT 1) prior ON true
     WHERE ${notSnapshotObservation} AND e.drep_id=ANY($1::text[]) AND e.event_type IN ('delegation','undelegation','registration','retirement','metadata_update')
       AND (e.event_type<>'metadata_update' OR NULLIF(e.tx_hash,'') IS NOT NULL)
       AND (NOT $6::boolean OR e.event_type IN ('delegation','undelegation'))
    UNION ALL
    ${STAKE_CHANGE_SOURCE_SQL}
    UNION ALL
    SELECT 'site-'||s.id,FLOOR((EXTRACT(EPOCH FROM s.occurred_at)*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer,s.occurred_at,'profile',
      jsonb_build_object('id','site-'||s.id,'type','profile_claim','eventType','profile_claim','origin','1694.io',
        'timestamp',s.occurred_at,'epochNo',FLOOR((EXTRACT(EPOCH FROM s.occurred_at)*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer,
        'epoch',FLOOR((EXTRACT(EPOCH FROM s.occurred_at)*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer,'txHash',NULL,'tx_hash',NULL)
      FROM drep_site_event s WHERE s.drep_id=ANY($1::text[]) AND NOT $6::boolean
    UNION ALL
    SELECT 'note-'||n.id,FLOOR((EXTRACT(EPOCH FROM n."createdAt")*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer,n."createdAt",'note',
      jsonb_build_object('id','note-'||n.id,'type','note','eventType','note','origin','1694.io','txHash',NULL,
        'timestamp',n."createdAt",'date',n."createdAt",'epochNo',FLOOR((EXTRACT(EPOCH FROM n."createdAt")*1000-$5::bigint)/${ACTIVITY_EPOCH_DURATION_MS})::integer,
        'title',n.title,'preview',n.preview,'visibility',n.visibility)
      FROM (${notes}) n WHERE NOT $6::boolean
  ), canonical AS NOT MATERIALIZED (
    SELECT * FROM source_events WHERE epoch BETWEEN COALESCE((SELECT MIN(epoch) FROM drep_timeline_event WHERE drep_id=ANY($1::text[]) AND event_type=CASE WHEN $6::boolean THEN 'delegation' ELSE 'registration' END AND epoch <= $4::integer),0) AND $4::integer
  ), filtered AS NOT MATERIALIZED (
    SELECT * FROM canonical WHERE epoch BETWEEN 0 AND $4::integer AND (cardinality($3::text[])=0 OR filter=ANY($3::text[]))
  )`;
}

/** Figures never read notes, and are independent of the requested page and filter. */
export const TIMELINE_FIGURES_SQL = `WITH votes AS (
  SELECT DISTINCT ON (proposal_id) * FROM proposal_votes WHERE voter=ANY($1::text[]) AND LOWER(voter_role)='drep' AND LOWER(vote) IN ('yes','no','abstain')
  ORDER BY proposal_id,block_slot DESC NULLS LAST,tx_index DESC NULLS LAST,block_time DESC NULLS LAST,id DESC
), changes AS (
  SELECT e.event_type,COALESCE(e.stake_address,e.metadata->>'stake_address') AS address,${historicalAmount} AS amount
    FROM drep_timeline_event e WHERE ${notSnapshotObservation} AND e.drep_id=ANY($1::text[]) AND e.epoch BETWEEN GREATEST(0,$2::integer-5) AND $2::integer AND e.event_type IN ('delegation','undelegation')
)
SELECT jsonb_build_object('delegationChanges',jsonb_build_object(
  'fromEpoch',GREATEST(0,$2::integer-5),'toEpoch',$2::integer,
  'joined',(SELECT COUNT(DISTINCT address) FROM changes WHERE event_type='delegation'),
  'left',(SELECT COUNT(DISTINCT address) FROM changes WHERE event_type='undelegation'),
  'netLovelace',(SELECT CASE WHEN COUNT(*)=COUNT(amount) THEN COALESCE(SUM(CASE WHEN event_type='delegation' THEN amount::numeric ELSE -amount::numeric END),0)::text ELSE NULL END FROM changes)))
 || CASE WHEN $3::boolean THEN '{}'::jsonb ELSE jsonb_build_object('votes',jsonb_build_object(
  'total',(SELECT COUNT(*) FROM votes),'yes',(SELECT COUNT(*) FROM votes WHERE LOWER(vote)='yes'),
  'no',(SELECT COUNT(*) FROM votes WHERE LOWER(vote)='no'),'abstain',(SELECT COUNT(*) FROM votes WHERE LOWER(vote)='abstain'),
  'withRationale',(SELECT COUNT(*) FROM votes WHERE anchor_url IS NOT NULL),
  'byEpoch',(SELECT jsonb_agg(jsonb_build_object('epoch',e,'count',(SELECT COUNT(*) FROM votes WHERE vote_epoch=e)) ORDER BY e)
    FROM generate_series(GREATEST(0,$2::integer-5),$2::integer) e))) END AS summary`;
