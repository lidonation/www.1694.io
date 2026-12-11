import type {
  ActionWithdrawal,
  AnchorCheck,
  GovernanceActionRecord,
} from './governance-action-record.types';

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
