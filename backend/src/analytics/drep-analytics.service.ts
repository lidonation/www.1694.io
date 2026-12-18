import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isoDate } from 'src/governance-actions/governance-action-freshness';
import { GatewayDelegationCounts } from './gateway-delegation-counts';
import { GatewayActions } from '../governance/gateway-actions';
import { GatewayVotes } from '../governance/gateway-votes';
import { readGatewayDRepTurnout } from './gateway-drep-turnout';
import { analyticsPeriod } from './analytics-period';
import { ACTIONS_ON_RECORD_FROM, GatewayTreasury } from './gateway-treasury';
import {
  GatewayDRepDistribution,
  type GatewayDRepEpoch,
} from './gateway-drep-distribution';
import type {
  AnalyticsSeries,
  DRepAnalytics,
  EpochPeriod,
} from './drep-analytics.types';

const SUMMARY_SOURCE = 'Cardano gateway / drep-distribution';

export const DREP_REASONS = {
  gap: 'gateway_epoch_gap',
} as const;

function unavailable<T>(source: string, reason: string): AnalyticsSeries<T> {
  return {
    source,
    status: 'unavailable',
    onRecordFromEpoch: null,
    latestEpoch: null,
    updatedAt: null,
    points: [],
    reason,
  };
}

/** Missing epochs inside the on-record window are gaps, never zero-valued. */
function epochSeries<T extends object>(
  source: string,
  epochs: GatewayDRepEpoch[],
  value: (epoch: GatewayDRepEpoch) => T | null,
  { from, to }: EpochPeriod,
  latestEpoch: number | null,
): AnalyticsSeries<T & { epoch: number }> {
  const points = epochs.flatMap((e) => {
    const v = value(e);
    return v === null ? [] : [{ epoch: e.epoch, ...v }];
  });
  const start = Math.max(from, ACTIONS_ON_RECORD_FROM);
  const expected = Math.max(0, to - start + 1);
  if (!points.length)
    return unavailable<T & { epoch: number }>(source, DREP_REASONS.gap);
  const complete = points.length >= expected;
  const newest = epochs.at(-1);
  return {
    source,
    status: complete ? 'complete' : 'partial',
    onRecordFromEpoch: ACTIONS_ON_RECORD_FROM,
    latestEpoch,
    updatedAt: isoDate(newest?.updatedAt ?? null),
    points,
    ...(complete ? {} : { reason: DREP_REASONS.gap }),
  };
}

@Injectable()
export class DRepAnalyticsService {
  private readonly logger = new Logger(DRepAnalyticsService.name);

  constructor(
    private readonly distribution: GatewayDRepDistribution,
    private readonly treasury: GatewayTreasury,
    private readonly actions: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly counts: GatewayDelegationCounts,
  ) {}

  async getDReps(from: unknown, to: unknown): Promise<DRepAnalytics> {
    const chainEpoch = await this.treasury.tip();
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch is unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    const [epochs, turnout, delegatingAddresses] = await Promise.all([
      this.distribution.read(
        Math.max(period.from, ACTIONS_ON_RECORD_FROM),
        period.to,
      ),
      readGatewayDRepTurnout(this.actions, this.votes, period),
      this.counts.read(period, chainEpoch),
    ]);
    if (!epochs.length && period.to >= ACTIONS_ON_RECORD_FROM) {
      this.logger.warn('No DRep distribution epoch could be read');
      throw new ServiceUnavailableException(
        'DRep analytics are temporarily unavailable.',
      );
    }
    const latest = epochs.reduce<number | null>(
      (max, e) => Math.max(max ?? e.tipEpoch, e.tipEpoch),
      null,
    );
    const series = <T extends object>(
      source: string,
      value: (e: GatewayDRepEpoch) => T | null,
    ) => epochSeries(source, epochs, value, period, latest);
    const { registered: registeredTurnout, ...activeTurnout } = turnout;
    return {
      period,
      chainEpoch,
      votingPower: series(SUMMARY_SOURCE, (e) => e.votingPower),
      concentration: series(SUMMARY_SOURCE, (e) => e.concentration),
      registeredDReps: series(SUMMARY_SOURCE, (e) => ({ count: e.registered })),
      activeDReps: series(SUMMARY_SOURCE, (e) => ({ count: e.active })),
      delegatingAddresses,
      turnout: activeTurnout,
      registeredTurnout,
      registeredStake: series(SUMMARY_SOURCE, (e) => ({
        lovelace: e.registeredLovelace,
      })),
    };
  }
}
