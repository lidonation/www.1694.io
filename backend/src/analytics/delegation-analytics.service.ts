import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { analyticsPeriod } from './analytics-period';
import { GatewayDelegationStake } from './gateway-delegation-stake';
import { GatewayDelegationSizes } from './gateway-delegation-sizes';
import { GatewayDelegationMovements } from './gateway-delegation-movements';
import {
  DELEGATOR_COUNT_SOURCE,
  GatewayDelegationCounts,
} from './gateway-delegation-counts';
import {
  DELEGATION_SIZE_BANDS,
  type DelegationAnalytics,
  type DelegationSeries,
} from './delegation-analytics.types';

/**
 * What each gateway series reports while its reader is off or failing
 * (docs/specs/625-gateway-analytics.md, "Delegation"). Never approximated.
 */
export const DELEGATION_UNAVAILABLE = {
  stakedAda: {
    source: 'Cardano gateway / drep-distribution',
    // drep_distr is voting power (stake plus rewards, without pool delegation),
    // not epoch_stake classified by each address's vote delegation.
    reason: 'gateway_stake_split_not_equivalent',
  },
  changes: {
    source: 'Cardano gateway / activity/events',
    // No deregistrations, no historical amounts, and no prior target per address.
    reason: 'gateway_delegation_movements_not_reproducible',
  },
  sizes: {
    source: 'Cardano gateway',
    reason: 'gateway_size_bands_not_available',
  },
} as const;

function unavailable<T>(
  part: keyof typeof DELEGATION_UNAVAILABLE,
): DelegationSeries<T> {
  return {
    ...DELEGATION_UNAVAILABLE[part],
    status: 'unavailable',
    onRecordFromEpoch: null,
    latestEpoch: null,
    updatedAt: null,
    points: [],
  };
}

@Injectable()
export class DelegationAnalyticsService {
  private readonly logger = new Logger(DelegationAnalyticsService.name);
  constructor(
    private readonly chain: BlockfrostService,
    private readonly counts: GatewayDelegationCounts,
    @Inject(GatewayDelegationStake)
    private readonly stake: GatewayDelegationStake,
    @Inject(GatewayDelegationSizes)
    private readonly sizes: GatewayDelegationSizes,
    @Inject(GatewayDelegationMovements)
    private readonly movements: GatewayDelegationMovements,
  ) {}

  /** A reader's series, or null after logging why it could not answer. */
  private settle<T>(label: string, read: Promise<T>): Promise<T | null> {
    return read.catch((error: unknown): null => {
      this.logger.warn(
        `Delegation analytics source unavailable: ${label} (${error instanceof Error ? error.message : 'unknown error'})`,
      );
      return null;
    });
  }

  /** Reads gateway-backed series without querying synced delegation tables. */
  async getDelegation(
    from?: number,
    to?: number,
  ): Promise<DelegationAnalytics> {
    const chainEpoch = await cachedChainEpoch(this.chain);
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch is unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    // Started early to overlap the delegator read; a rejection must not go unobserved.
    const stakedAda = this.settle(
      'staked ADA',
      this.stake.read(period, chainEpoch),
    );
    const sizes = this.settle(
      'size bands',
      this.sizes.read(period, chainEpoch),
    );
    const changes = this.settle(
      'movements',
      this.movements.read(period, chainEpoch),
    );
    let delegators: DelegationAnalytics['delegators'] | null = null;
    try {
      delegators = await this.counts.read(period, chainEpoch);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(
        `Delegation analytics source unavailable: delegator counts (${reason})`,
      );
    }
    const sizeSeries = (await sizes) ?? unavailable('sizes');
    return {
      period,
      chainEpoch,
      sizeBands: DELEGATION_SIZE_BANDS,
      stakedAda: (await stakedAda) ?? unavailable('stakedAda'),
      changes: (await changes) ?? unavailable('changes'),
      delegators: delegators ?? {
        source: DELEGATOR_COUNT_SOURCE,
        status: 'unavailable',
        onRecordFromEpoch: null,
        latestEpoch: null,
        updatedAt: null,
        points: [],
      },
      sizes: sizeSeries,
      latestSize:
        sizeSeries.points.find(({ epoch }) => epoch === period.to) ?? null,
      changedInPeriod: { addresses: null, lovelace: null },
    };
  }
}
