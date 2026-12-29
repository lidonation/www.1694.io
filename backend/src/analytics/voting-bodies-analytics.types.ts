import type { VotingBody } from '../common/governance-tally.types';
import type { EpochPeriod, AnalyticsSeries } from './drep-analytics.types';

/** Percentages use 0–100; null is missing evidence, never zero. */
export interface BodyActionPoint {
  actionId: string;
  closedEpoch: number;
  type: string;
  body: VotingBody;
  yes: number | null;
  no: number | null;
  abstain: number | null;
  turnout: number | null;
  threshold: number | null;
  /** Set when `threshold` is the default for display and not from the chain. */
  thresholdIsDefault?: true;
  denominator: 'epoch_snapshot' | 'current' | 'seats' | 'unavailable';
  reasons: string[];
}
export interface BodyTypeAverage {
  type: string;
  body: VotingBody;
  closedActions: number;
  eligibleActions: number;
  /** Actions the body could vote on, including those with no votes cast. */
  votedActions: number;
  sharesRecorded: number;
  turnoutRecorded: number;
  yes: number | null;
  no: number | null;
  abstain: number | null;
  turnout: number | null;
}
export interface CommitteePoint {
  epoch: number;
  seated: number | null;
  minimumSize: number | null;
  threshold: number | null;
  /** Set when `threshold` is the default for display and not from the chain. */
  thresholdIsDefault?: true;
  members: { coldCredential: string; termEnd: number; name?: string }[] | null;
  reasons: string[];
}
export interface VotingBodiesAnalytics {
  period: EpochPeriod;
  chainEpoch: number;
  closedActions: number | null;
  votesByType: AnalyticsSeries<BodyTypeAverage>;
  turnout: AnalyticsSeries<BodyActionPoint>;
  committee: AnalyticsSeries<CommitteePoint>;
  coverage: { poolSnapshotsFromEpoch: number | null };
}
