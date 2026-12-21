/**
 * Dependency-free DRep timeline contract shared with the frontend. The frontend
 * image copies this one file (frontend/Dockerfile), so it must import nothing.
 */
export const TIMELINE_DEFAULT_MIN_ITEMS = 20;
export const TIMELINE_MAX_MIN_ITEMS = 100;
/** Canonical `filterValues`; the URL chips are translated client-side. */
export const TIMELINE_FILTERS = [
  'voting_activity',
  'delegation',
  'note',
  'poll_response',
  'budget_ballot',
] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];
/**
 * Independent Timeline sources. `chain` is read from the Cardano gateway at
 * request time; `site` is 1694.io's own claims and the reader's permitted notes.
 * A request without `sources` answers both, merged.
 */
export const TIMELINE_SOURCES = ['chain', 'site'] as const;
export type TimelineSource = (typeof TIMELINE_SOURCES)[number];
/**
 * Gateway delegation history: read in full, cut at a read bound (nothing
 * before `fromEpoch` shown), verified only through an earlier checkpoint
 * (nothing after `throughEpoch` shown), or not readable.
 */
export type TimelineDelegationAvailability =
  | { state: 'available' }
  | { state: 'partial'; fromEpoch: number }
  | { state: 'behind'; throughEpoch: number; fromEpoch?: number }
  | { state: 'unavailable' };
export const STAKE_CHANGE_MIN_ADA = 1_000;
export const STAKE_CHANGE_MIN_PERCENT = 1;
export type TimelineOrigin = 'chain' | '1694.io';
export type DelegationTarget =
  | { kind: 'unknown' | 'none' }
  | { kind: 'always_abstain' | 'always_no_confidence'; id: string }
  | { kind: 'drep'; id: string; name: string | null };
export interface TimelineSummary {
  /** Null: no verified source for delegation movements; never shown as zero. */
  delegationChanges: {
    joined: number;
    left: number;
    netLovelace: string | null;
    fromEpoch: number;
    toEpoch: number;
  } | null;
  /**
   * Delegators who joined and left in the current epoch alone (DRep OG image,
   * #795). Null when the history is not proven through that epoch.
   */
  epochChanges?: { epoch: number; joined: number; left: number } | null;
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
  /** The gateway slot the votes were read at; null when nothing was read. */
  sourceRevision: string | null;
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
