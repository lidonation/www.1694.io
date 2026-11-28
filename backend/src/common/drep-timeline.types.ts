import type { TimelineEntry } from './types';
import type { ActivityItem } from '../activity/activity.types';

export const TIMELINE_DEFAULT_MIN_ITEMS = 20;
export const TIMELINE_MAX_MIN_ITEMS = 100;
export const STAKE_CHANGE_MIN_ADA = 1_000;
export const STAKE_CHANGE_MIN_PERCENT = 1;
export type TimelineOrigin = 'chain' | '1694.io';
export type TimelineAction = NonNullable<ActivityItem['action']> & {
  status: string;
};
export type DelegationTarget =
  | { kind: 'unknown' | 'none' }
  | { kind: 'always_abstain' | 'always_no_confidence'; id: string }
  | { kind: 'drep'; id: string; name: string | null };
export interface TimelineOptions {
  cursor?: string;
  filterValues?: string[];
  minItems?: number;
  loadDirection?: 'older' | 'newer';
  /** Resolved only by JwtStrategy, never from a query parameter. */
  readerStakeKey?: string;
}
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

/** Canonical fields shared with activity; legacy presentation aliases remain additive. */
export interface DRepTimelineEntry extends TimelineEntry {
  id: string;
  epochNo: number;
  origin?: TimelineOrigin;
  txHash?: string | null;
  action?: TimelineAction;
  rationale?: { url: string; hash: string | null } | null;
  total_stake?: string | null;
  stake_address?: string;
  from?: DelegationTarget;
  to?: DelegationTarget;
  preview?: string;
  items?: DRepTimelineEntry[];
}
