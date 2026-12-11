/** Evidence coverage is independent of optional titles, abstracts and previews. */
export const TIMELINE_COVERAGE_SOURCES = [
  'registration',
  'retirement',
  'metadata_update',
  'delegation',
  'undelegation',
  'votes',
  'profile_claim',
  'stake_changes',
  'note_publication',
] as const;
export type TimelineCoverageSource = (typeof TIMELINE_COVERAGE_SOURCES)[number];
export interface TimelineCoverage {
  state: 'unknown' | 'incomplete' | 'complete';
  /** Whole record since first registration (earliest delegation for automatic options). */
  fromEpoch: number | null;
  throughEpoch: number | null;
  updatedAt: string | null;
  stale: boolean | null;
}
/** Operator-only receipt; never serialize these diagnostics in an HTTP response. */
export interface TimelineSourceCoverage {
  source: TimelineCoverageSource;
  state: 'verified' | 'revoked';
  range_basis: 'first_registration' | 'earliest_delegation';
  from_epoch: number;
  through_epoch: number;
  through_slot: string;
  through_hash: string;
  successful_at: Date | string;
}
