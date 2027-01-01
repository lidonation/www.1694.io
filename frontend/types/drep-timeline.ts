import type {
  ActivityBeforeGovernance,
  ActivityTreasury,
} from '../../backend/src/activity/activity.types';
import type {
  DelegationTarget,
  TimelineDelegationAvailability,
} from '../../backend/src/common/drep-timeline.contract';

export interface TimelineApiEntry {
  id: string;
  type?: string;
  timestamp?: string;
  visibility?: string;
  epochNo?: number;
  title?: string;
  preview?: string;
  txHash?: string | null;
  poll?: { txHash: string; index: number; title: string };
  /** An Ekklesia budget ballot: one entry per DRep per frozen ballot. */
  ballot?: {
    id: string;
    title: string;
    href: string;
    voted: number;
    total: number;
  };
  donationLovelace?: string;
  /** What a tracked treasury contract did in one transaction. */
  treasury?: ActivityTreasury;
  /** Treasury history from before governance. */
  beforeGovernance?: ActivityBeforeGovernance;
  total_stake?: string | null;
  stake_address?: string;
  from?: DelegationTarget;
  to?: DelegationTarget;
  deltaLovelace?: string | null;
  stakeAfterLovelace?: string | null;
  count?: number;
  joinedCount?: number;
  leftCount?: number;
  stakeChangeCount?: number;
  netLovelace?: string | null;
  items?: readonly TimelineApiEntry[];
  [key: string]: unknown;
}
export interface TimelineApiEpoch {
  epochNo: number;
  items: readonly TimelineApiEntry[];
  startTime?: string;
  endTime?: string;
}
export interface DRepTimelinePage {
  epochs: readonly TimelineApiEpoch[];
  nextCursor: string | null;
  prevCursor: string | null;
  firstEpoch?: number;
  lastEpoch?: number;
  registrationEpoch?: number | null;
  recordStartEpoch?: number | null;
  emptyEpochs?: number[];
  hasActivity?: boolean;
  matchingEventCount?: number;
  updatedAt?: string | null;
  epoch?: number | null;
  chainEpoch?: number | null;
  windowEpoch?: number;
  figuresRevision?: string | null;
  completeness?: {
    stakeChanges?: string;
    unplacedVoteCount?: number;
    delegations?: TimelineDelegationAvailability;
    /** The gateway could not list this DRep's CIP-179 poll responses. */
    pollResponses?: 'unavailable';
    /** Frozen Ekklesia ballot entries could not be read. */
    budgetBallots?: 'unavailable';
  };
}
