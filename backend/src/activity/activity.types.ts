/** The Home floor is independent of the per-DRep stake-change thresholds. */
export const HOME_DELEGATION_MIN_ADA = 500;
export const ACTIVITY_LIMIT = 100;
export const ACTIVITY_CACHE_MS = 15_000;
export const ACTIVITY_CACHE_ENTRIES = 64;
export const ACTIVITY_EPOCH_DURATION_MS = 432_000_000;

export type ActivityKind = 'vote' | 'note' | 'delegation' | 'delegation_group';
export interface ActivityPosition {
  time: string;
  kind: ActivityKind;
  id: string;
}
export interface ActivityItem extends ActivityPosition {
  cursor: string;
  timestamp: string;
  epoch: number | null;
  drep: { id: string; name: string | null } | null;
  vote?: 'yes' | 'no' | 'abstain';
  action?: { id: string; title: string | null; type: string | null };
  title?: string;
  amountAda?: string | null;
  stakeAddress?: string;
  count?: number;
  day?: string;
}
export interface ActivityPage {
  items: ActivityItem[];
  nextCursor: string | null;
  prevCursor: string | null;
  relocated: boolean;
  /** Counts feed rows, not individual members of delegation groups. */
  count: number;
  /** Existing groups changed since the head watermark; not new rows. */
  updatedGroups: ActivityItem[];
  headCursor: string | null;
}
