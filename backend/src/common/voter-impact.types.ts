import type { CurrentDelegation } from './profile-api.types';

export interface ImpactPeriod {
  id: string;
  kind: 'drep' | 'always_abstain' | 'always_no_confidence';
  drep_id: string;
  drep_name: string | null;
  start: string | null;
  end: string | null;
  start_epoch: number | null;
  end_epoch: number | null;
  is_current: boolean;
  /** False for sync-time stops or an unconfirmed open end. */
  usable: boolean;
}

export interface ImpactSummary {
  /** Observed matches, not complete lifetime figures. */
  actions: number;
  dreps: number;
  byAutomatic: Array<{
    kind: 'always_abstain' | 'always_no_confidence';
    actions: number;
    is_current: boolean;
  }>;
  byDrep: Array<{
    drep_id: string;
    drep_name: string | null;
    actions: number;
    is_current: boolean;
  }>;
}

export const IMPACT_ACTION_TYPES = [
  'hard_fork_initiation',
  'new_committee',
  'new_constitution',
  'info_action',
  'no_confidence',
  'parameter_change',
  'treasury_withdrawals',
] as const;
export type ImpactActionType = (typeof IMPACT_ACTION_TYPES)[number];
export interface ImpactTypeTotal {
  type: ImpactActionType;
  yes: number;
  no: number;
  abstain: number;
  noVote: number;
  total: number;
}
export interface ImpactTreasuryPart {
  lovelace: string;
  count: number;
}
export interface ImpactTreasuryTotal {
  yes: ImpactTreasuryPart;
  no: ImpactTreasuryPart;
  abstainedOrNoVote: ImpactTreasuryPart;
  total: ImpactTreasuryPart;
}
export type ImpactAggregateReason =
  | 'historical_votes_unavailable'
  | 'delegation_history_unavailable'
  | 'action_boundaries_unavailable'
  | 'treasury_amounts_unavailable'
  | 'not_applicable';
export interface ImpactAggregates {
  byType: ImpactTypeTotal[] | null;
  treasury: ImpactTreasuryTotal | null;
  /** Compatibility summary; use the per-card reasons for partial availability. */
  reason: ImpactAggregateReason | null;
  byTypeReason?: ImpactAggregateReason | null;
  treasuryReason?: ImpactAggregateReason | null;
}

export interface ImpactContext {
  current_delegation: CurrentDelegation;
  periods: ImpactPeriod[];
  history: {
    coverage: 'observed' | 'complete' | 'not_applicable';
    reason:
      'historical_coverage_unverified' | 'deregistrations_unavailable' | null;
    /** Missing local events are never proof the address never delegated. */
    state: 'delegated' | 'never_delegated' | 'unknown' | 'not_applicable';
  };
  summary: ImpactSummary;
  aggregates: ImpactAggregates;
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}
