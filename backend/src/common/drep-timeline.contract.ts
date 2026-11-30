/**
 * Dependency-free DRep timeline contract shared with the frontend. The frontend
 * image copies this one file (frontend/Dockerfile), so it must import nothing.
 */
export const TIMELINE_DEFAULT_MIN_ITEMS = 20;
export const TIMELINE_MAX_MIN_ITEMS = 100;
/** Canonical `filterValues`; the URL chips (va/d/n) are translated client-side. */
export const TIMELINE_FILTERS = [
  'voting_activity',
  'delegation',
  'note',
] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];
export const STAKE_CHANGE_MIN_ADA = 1_000;
export const STAKE_CHANGE_MIN_PERCENT = 1;
export type TimelineOrigin = 'chain' | '1694.io';
export type DelegationTarget =
  | { kind: 'unknown' | 'none' }
  | { kind: 'always_abstain' | 'always_no_confidence'; id: string }
  | { kind: 'drep'; id: string; name: string | null };
export interface TimelineSummary {
  delegationChanges: {
    joined: number;
    left: number;
    netLovelace: string | null;
    fromEpoch: number;
    toEpoch: number;
  };
  votes?: {
    total: number;
    yes: number;
    no: number;
    abstain: number;
    withRationale: number;
    byEpoch: { epoch: number; count: number }[];
  };
}

export interface TimelineFiguresResponse {
  summary: TimelineSummary;
  network: string;
  canonicalDrepId: string;
  sourceRevision: string;
  sourceUpdatedAt: string | null;
  epoch: number;
  coverage: 'unknown';
}

/** Derived at a proved epoch boundary, not a transaction/certificate. */
export interface StakeChangeFields {
  stake_address: string;
  /** Signed decimal-string lovelace (negative for a decrease). */
  deltaLovelace: string;
  stakeAfterLovelace: string;
  txHash: null;
}
