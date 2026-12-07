import {
  GOVERNANCE_ACTION_TYPES,
  type DRepVotingRecordTotals,
} from 'src/common/drep-votes.types';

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
}
export interface DRepVotesQueryResult {
  located_page: number | null;
  rows: DRepVoteRow[];
  total_items: number;
  totals: DRepVotingRecordTotals | null;
  registration_epoch: number | null;
}

const knownTypes = new Set<string | null>(GOVERNANCE_ACTION_TYPES);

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
