import type { TimelineEntry } from './types';
import type {
  DelegationTarget,
  StakeChangeFields,
  TimelineOrigin,
  TimelineSource,
} from './drep-timeline.contract';
import type {
  ActivityBallot,
  ActivityItem,
  ActivityRationale,
  PollReference,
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
  /** One independent source; both, merged, when absent. */
  sources?: TimelineSource;
  /** Exact window from the cursor to this epoch, so a second source can fill the same epochs. */
  throughEpoch?: number;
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
  poll?: PollReference;
  /** An Ekklesia budget ballot entry: one per DRep per frozen ballot. */
  ballot?: ActivityBallot;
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
