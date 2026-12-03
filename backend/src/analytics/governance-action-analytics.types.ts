import type { GovernanceActionType } from '../governance-actions/governance-actions.schemas';
import type { AnalyticsPart, AnalyticsPeriod } from './analytics.types';

export interface ActionTypeCount {
  type: GovernanceActionType;
  count: number;
}
export interface ActionOutcomes {
  type: GovernanceActionType;
  submitted: number;
  enacted: number;
  expired: number;
  dropped: number;
  live: number;
}
export interface ActionTiming {
  actionId: string;
  type: GovernanceActionType;
  submittedEpoch: number;
  ratifiedEpoch: number;
  enactedEpoch: number;
  epochsToRatification: number;
  epochsToEnactment: number;
}
export interface ActionTimingMedian {
  count: number;
  epochsToRatification: number | null;
  epochsToEnactment: number | null;
}
export interface GovernanceActionData {
  throughEpoch: number;
  submitted: { epoch: number; types: ActionTypeCount[] }[];
  outcomes: ActionOutcomes[];
  inVoting: { epoch: number; count: number }[];
  timing: {
    actions: ActionTiming[];
    overall: ActionTimingMedian;
    byType: (ActionTimingMedian & {
      type: GovernanceActionType;
      canEnact: boolean;
    })[];
  };
  keyFigures: {
    submittedInPeriod: number;
    submittedSince507: number;
    inVotingNow: number;
    treasuryWithdrawalsInVotingNow: number;
    nowEpoch: number;
    enactedInPeriod: number;
    votingClosedInPeriod: number;
    medianEpochsToEnactment: number | null;
  };
}
export interface GovernanceActionAnalytics {
  network: 'mainnet' | 'preview';
  chainEpoch: number | null;
  period: Omit<AnalyticsPeriod, 'horizonSource'> & {
    horizonSource: 'chain' | 'proposals_sync';
  };
  actions: AnalyticsPart<GovernanceActionData>;
  /** The #476 pot, in lovelace; not a count multiplied by the deposit. */
  depositsLocked: AnalyticsPart<{ epoch: number; amount: string }[]>;
}
