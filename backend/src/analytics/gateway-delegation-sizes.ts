import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  DELEGATION_SIZE_BANDS,
  type DelegationSizePoint,
} from './delegation-analytics.types';
import { GatewayEpochSeries, lovelace } from './gateway-epoch-series';

const count = z.number().int().nonnegative();
const row = z.object({
  epoch: count,
  observed_at: z.iso.datetime(),
  // The gateway's five bands, in the same order and ids as DELEGATION_SIZE_BANDS.
  bands: z
    .array(z.object({ band: z.string(), addresses: count, lovelace }))
    .length(DELEGATION_SIZE_BANDS.length)
    .refine((bands) =>
      bands.every((band, i) => band.band === DELEGATION_SIZE_BANDS[i].id),
    ),
});
type SizeRow = z.infer<typeof row>;

/** Shares of all banded addresses and lovelace; unknown (null) when there are none. */
export function sizePoint({ epoch, bands }: SizeRow): DelegationSizePoint {
  const addresses = bands.reduce((n, band) => n + band.addresses, 0);
  const total = bands.reduce((n, band) => n + BigInt(band.lovelace), 0n);
  return {
    epoch,
    bands: bands.map((band) => ({
      id: band.band,
      addresses: band.addresses,
      lovelace: band.lovelace,
      delegatorShare: addresses ? (band.addresses / addresses) * 100 : null,
      lovelaceShare:
        total > 0n
          ? Number((BigInt(band.lovelace) * 1_000_000n) / total) / 10_000
          : null,
    })),
  };
}

/** Size bands of addresses delegated to an ordinary DRep at each opening (#625). */
@Injectable()
export class GatewayDelegationSizes extends GatewayEpochSeries<
  SizeRow,
  DelegationSizePoint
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
        route: 'delegation-sizes',
        setting: 'delegation-sizes',
        row,
        point: sizePoint,
        lag: 1,
        gapReason: 'gateway_delegation_sizes_gap',
      },
      runtime,
      config,
      chain,
      cache,
    );
  }
}
