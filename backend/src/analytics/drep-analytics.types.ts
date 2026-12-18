import type { DRepTurnout, VotingPowerConcentration } from 'src/common/types';

export interface EpochPeriod {
  from: number;
  to: number;
}

export interface AnalyticsSeries<Point> {
  source: string;
  status: 'complete' | 'partial' | 'unavailable';
  onRecordFromEpoch: number | null;
  latestEpoch: number | null;
  updatedAt: string | null;
  points: Point[];
  /** Why the series is unavailable or partial, when known. */
  reason?: string;
}

export interface DRepVotingPowerLovelace {
  delegatedToDReps: string;
  alwaysAbstain: string;
  alwaysNoConfidence: string;
  total: string;
}

type EpochPoint<T> = T & { epoch: number };
type CountPoint = EpochPoint<{ count: number }>;

export interface ActionTurnoutPoint {
  actionId: string;
  closedEpoch: number;
  percentage: number | null;
  denominator: 'epoch_snapshot' | 'current' | 'unavailable';
}

export type DRepTurnoutSeries = AnalyticsSeries<ActionTurnoutPoint> & {
  rollingAverage: EpochPoint<
    Pick<
      DRepTurnout,
      'percentage' | 'actionCount' | 'windowEpochs' | 'denominator'
    >
  >[];
};

export interface DRepAnalytics {
  period: EpochPeriod;
  chainEpoch: number;
  votingPower: AnalyticsSeries<EpochPoint<DRepVotingPowerLovelace>>;
  concentration: AnalyticsSeries<EpochPoint<VotingPowerConcentration>>;
  activeDReps: AnalyticsSeries<CountPoint>;
  registeredDReps: AnalyticsSeries<CountPoint>;
  delegatingAddresses: AnalyticsSeries<CountPoint>;
  turnout: DRepTurnoutSeries;
  registeredTurnout: DRepTurnoutSeries;
  registeredStake: AnalyticsSeries<EpochPoint<{ lovelace: string }>>;
}
