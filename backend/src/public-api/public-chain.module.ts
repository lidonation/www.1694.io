import { Module } from '@nestjs/common';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { CHAIN_CACHE, GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { GovernanceService } from 'src/governance/governance.service';
import {
  MemoryChainCache,
  StrictGatewayActions,
  strictChainEpoch,
} from './strict-gateway';

const CHAIN_CACHE_MAX_BYTES = 16 * 1024 * 1024;

/** What every `/v1` route that reads the chain shares: one cache and one strict reader. */
@Module({
  imports: [BlockfrostModule],
  providers: [
    MetadataFetcher,
    GatewayVotes,
    { provide: GatewayActions, useClass: StrictGatewayActions },
    {
      provide: GovernanceService,
      inject: [BlockfrostService],
      useFactory: strictChainEpoch,
    },
    {
      provide: CHAIN_CACHE,
      useFactory: () => new MemoryChainCache(CHAIN_CACHE_MAX_BYTES),
    },
  ],
  exports: [
    BlockfrostModule,
    CHAIN_CACHE,
    GatewayActions,
    GatewayVotes,
    GovernanceService,
    MetadataFetcher,
  ],
})
export class PublicChainModule {}
