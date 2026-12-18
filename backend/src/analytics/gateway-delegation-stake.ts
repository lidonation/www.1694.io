import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import type { StakedDelegationPoint } from './delegation-analytics.types';
import { GatewayEpochSeries, lovelace } from './gateway-epoch-series';

const row = z
  .object({
    epoch: z.number().int().nonnegative(),
    observed_at: z.iso.datetime(),
    delegated_to_dreps: lovelace,
    automatic_options: lovelace,
    no_governance_delegation: lovelace,
    total: lovelace,
  })
  // A split that does not add up drops the whole window as a gap.
  .refine(
    (r) =>
      BigInt(r.total) ===
      BigInt(r.delegated_to_dreps) +
        BigInt(r.automatic_options) +
        BigInt(r.no_governance_delegation),
  );
type StakeRow = z.infer<typeof row>;

/**
 * Exact staked ADA by governance delegation at each closed epoch (#625). The
 * projection only records closed epochs, so the open one is reported as not
 * settled rather than as a gap.
 */
@Injectable()
export class GatewayDelegationStake extends GatewayEpochSeries<
  StakeRow,
  StakedDelegationPoint
> {
  constructor(
    @Inject(RuntimeConfigService)
    runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @Inject(ConfigService) config: ConfigService,
    @Inject(BlockfrostService) chain: BlockfrostService,
    @Inject(CHAIN_CACHE) cache: ChainCache,
  ) {
    super(
      {
        route: 'delegation-stake',
        setting: 'delegation-stake',
        row,
        point: (r) => ({
          epoch: r.epoch,
          delegatedToDReps: r.delegated_to_dreps,
          automaticOptions: r.automatic_options,
          noGovernanceDelegation: r.no_governance_delegation,
          total: r.total,
        }),
        lag: 1,
        gapReason: 'gateway_delegation_stake_gap',
      },
      runtime,
      config,
      chain,
      cache,
    );
  }
}
