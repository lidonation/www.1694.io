export const TREASURY_HISTORY_QUEUE = 'treasury-history';
export const TREASURY_HISTORY_JOB = 'treasury-history-job';

export type TreasuryNetwork = 'mainnet' | 'preview';
export type TreasuryIssue =
  | 'missing_opening'
  | 'missing_reward_pot'
  | 'missing_inputs'
  | 'unverified_deposit'
  | 'unreconciled';

interface MovementFields {
  reference: string;
  /** Decimal lovelace, signed for inter-pot transfers. */
  amount: string;
  tx_hash: string;
  occurred_at: string;
}

export type TreasuryMovement = MovementFields &
  (
    | {
        kind: 'donation';
        paying_addresses: { address: string; stake_address: string | null }[];
      }
    | {
        kind: 'proposal_deposit' | 'pool_deposit' | 'pot_transfer';
        paying_addresses: null;
      }
  );

export interface TreasuryPots {
  epoch: number;
  treasury: string;
  reserves: string;
  fees: string;
  deposits_stake: string;
  deposits_drep: string;
  deposits_proposal: string;
}

export interface TreasuryEpoch extends TreasuryPots {
  treasury_delta: string | null;
  income_fees: string | null;
  income_reserves: string | null;
  withdrawals_paid: string;
  withdrawals_unpaid: string;
  legacy_treasury_rewards: string;
  incomplete_reason: TreasuryIssue | null;
  movements: TreasuryMovement[];
}
