import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import type { DelegationChangePoint } from './delegation-analytics.types';
import { GatewayEpochSeries, lovelace } from './gateway-epoch-series';

const movement = z.object({
  addresses: z.number().int().nonnegative(),
  lovelace,
});
const row = z.object({
  epoch: z.number().int().nonnegative(),
  observed_at: z.iso.datetime(),
  first: movement,
  changed: movement,
  removed: movement,
});
type MovementRow = z.infer<typeof row>;

/**
 * Each address's governance delegation target at the epoch's opening against
 * the next opening (#625): first, changed and removed addresses with lovelace.
 */
@Injectable()
export class GatewayDelegationMovements extends GatewayEpochSeries<
  MovementRow,
  DelegationChangePoint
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
        route: 'delegation-movements',
        setting: 'delegation-movements',
        row,
        point: ({ epoch, first, changed, removed }) => ({
          epoch,
          first,
          changed,
          removed,
        }),
        lag: 2,
        gapReason: 'gateway_delegation_movements_gap',
      },
      runtime,
      config,
      chain,
      cache,
    );
  }
}
