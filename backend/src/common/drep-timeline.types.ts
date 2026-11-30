import type { TimelineEntry } from './types';
import type {
  DelegationTarget,
  StakeChangeFields,
  TimelineOrigin,
} from './drep-timeline.contract';
import type {
  ActivityItem,
  ActivityRationale,
} from '../activity/activity.types';

export * from './drep-timeline.contract';
export type TimelineAction = NonNullable<ActivityItem['action']> & {
  status: string;
};
export interface TimelineOptions {
  cursor?: string;
  filterValues?: string[];
  minItems?: number;
  loadDirection?: 'older' | 'newer';
  /** Resolved only by JwtStrategy, never from a query parameter. */
  readerStakeKey?: string;
}
/** Canonical fields shared with activity; legacy presentation aliases remain additive. */
export interface DRepTimelineEntry extends TimelineEntry {
  id: string;
  epochNo: number;
  origin?: TimelineOrigin;
  txHash?: string | null;
  action?: TimelineAction;
  rationale?: ActivityRationale | null;
  total_stake?: string | null;
  deltaLovelace?: StakeChangeFields['deltaLovelace'];
  stakeAfterLovelace?: StakeChangeFields['stakeAfterLovelace'];
  stake_address?: string;
  from?: DelegationTarget;
  to?: DelegationTarget;
  preview?: ActivityItem['preview'];
  items?: DRepTimelineEntry[];
}
