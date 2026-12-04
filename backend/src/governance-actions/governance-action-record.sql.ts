import type {
  ActionWithdrawal,
  AnchorCheck,
  GovernanceActionRecord,
} from './governance-action-record.types';
import {
  ABSTRACT_SQL,
  MOTIVATION_SQL,
  RATIONALE_SQL,
  STATUS_SQL,
  SYNC_COMPLETION_JOIN,
  TITLE_SQL,
  TYPE_SQL,
} from './governance-actions.sql';

export interface IndexedAction {
  id: string;
  tx_hash: string;
  cert_index: number;
  type: GovernanceActionRecord['type'];
  status: GovernanceActionRecord['status'];
  title: string | null;
  abstract: string | null;
  motivation: string | null;
  rationale: string | null;
  anchor_url: string | null;
  anchor_hash: string | null;
  anchor_state: AnchorCheck | null;
  deposit_lovelace: string | null;
  return_stake_address: string | null;
  block_time: Date | null;
  submission_epoch: number | null;
  expiration_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  expired_epoch: number | null;
  dropped_epoch: number | null;
  facts_version: number;
  withdrawal_total_lovelace: string | null;
  withdrawals: ActionWithdrawal[];
  boundaries: Array<{ epoch: number; start: string; end: string }>;
  updated_at: Date | null;
  epoch: number | null;
}

export const ACTION_RECORD_SQL = `SELECT p.id,p.tx_hash,p.cert_index,
  ${TYPE_SQL} AS type, ${STATUS_SQL} AS status, ${TITLE_SQL} AS title, ${ABSTRACT_SQL} AS abstract,
  ${MOTIVATION_SQL} AS motivation, ${RATIONALE_SQL} AS rationale,
  m.url AS anchor_url,m.hash AS anchor_hash,m.anchor_check AS anchor_state,
  p.deposit_lovelace::text,p.return_stake_address,p.block_time,p.submission_epoch,p.expiration_epoch,
  p.ratified_epoch,p.enacted_epoch,p.expired_epoch,p.dropped_epoch,p.withdrawal_total_lovelace::text,p.facts_version,
  ARRAY(SELECT jsonb_build_object('address',w.stake_address,'amountLovelace',w.amount_lovelace::text,'isScript',w.is_script)
    FROM proposal_withdrawals w WHERE p.governance_type='treasury_withdrawals' AND w.proposal_id=p.id
    ORDER BY w.stake_address) AS withdrawals,
  ARRAY(SELECT jsonb_build_object('epoch',e.epoch_no,'start',e.start_time,'end',e.end_time)
    FROM governance_epochs e WHERE e.epoch_no=ANY(ARRAY[p.expiration_epoch,p.ratified_epoch,p.enacted_epoch,p.expired_epoch,
      p.dropped_epoch,CASE WHEN p.ratified_epoch<2147483647 THEN p.ratified_epoch+1 END])) AS boundaries,
  completion.finished_at AS updated_at,completion.epoch
  FROM proposals p LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
  ${SYNC_COMPLETION_JOIN}
  WHERE p.tx_hash=$2 AND p.cert_index=$3`;
