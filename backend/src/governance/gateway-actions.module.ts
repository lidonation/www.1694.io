import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { CHAIN_CACHE, GatewayActions } from './gateway-actions';
import { GatewayActivity } from './gateway-activity';
import { GatewayDReps } from './gateway-dreps';
import { GatewayVotes } from './gateway-votes';
import { RedisChainCache } from './redis-chain-cache';

@Module({
  imports: [ConfigModule, BlockfrostModule],
  providers: [
    GatewayActions,
    GatewayVotes,
    GatewayActivity,
    GatewayDReps,
    MetadataFetcher,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
  ],
  exports: [
    GatewayActions,
    GatewayVotes,
    GatewayActivity,
    GatewayDReps,
    CHAIN_CACHE,
  ],
})
export class GatewayActionsModule {}
