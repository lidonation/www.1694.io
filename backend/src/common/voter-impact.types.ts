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

export interface ImpactContext {
  current_delegation: CurrentDelegation;
  periods: ImpactPeriod[];
  history: {
    coverage: 'observed' | 'complete' | 'not_applicable';
    reason: 'historical_coverage_unverified' | null;
    /** Missing local events are never proof the address never delegated. */
    state: 'delegated' | 'never_delegated' | 'unknown' | 'not_applicable';
  };
  summary: ImpactSummary;
  aggregates: {
    byType: null;
    treasury: null;
    reason: 'historical_votes_unavailable';
  };
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}
