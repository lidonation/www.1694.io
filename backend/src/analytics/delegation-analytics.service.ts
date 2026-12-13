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
import { DRepAnalyticsService } from './drep-analytics.service';
import {
  DELEGATION_SIZE_BANDS,
  type DelegationAnalytics,
  type DelegationSeries,
} from './delegation-analytics.types';

/**
 * Series whose synced-table writers were removed with chain sync and which the
 * Cardano gateway cannot reproduce exactly (docs/specs/625-gateway-analytics.md,
 * "Delegation"). They stay unavailable rather than approximated.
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
    private readonly dreps: DRepAnalyticsService,
    @Inject(GatewayDelegationStake)
    private readonly stake: GatewayDelegationStake,
  ) {}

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
    const stakedAda = this.stake
      .read(period, chainEpoch)
      .catch((error: unknown): null => {
        this.logger.warn(
          `Delegation analytics source unavailable: staked ADA (${error instanceof Error ? error.message : 'unknown error'})`,
        );
        return null;
      });
    let delegators: DelegationAnalytics['delegators'] | null = null;
    try {
      delegators = (await this.dreps.getDReps(period.from, period.to))
        .delegatingAddresses;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(
        `Delegation analytics source unavailable: delegator counts (${reason})`,
      );
    }
    return {
      period,
      chainEpoch,
      sizeBands: DELEGATION_SIZE_BANDS,
      stakedAda: (await stakedAda) ?? unavailable('stakedAda'),
      changes: unavailable('changes'),
      delegators: delegators ?? {
        source: 'DRep delegator reconciliation',
        status: 'unavailable',
        onRecordFromEpoch: null,
        latestEpoch: null,
        updatedAt: null,
        points: [],
      },
      sizes: unavailable('sizes'),
      latestSize: null,
      changedInPeriod: { addresses: null, lovelace: null },
    };
  }
}
