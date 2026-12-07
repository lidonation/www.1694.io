import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { CHAIN_CACHE, GatewayActions } from './gateway-actions';
import { GatewayVotes } from './gateway-votes';
import { RedisChainCache } from './redis-chain-cache';

@Module({
  imports: [ConfigModule, BlockfrostModule],
  providers: [
    GatewayActions,
    GatewayVotes,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
  ],
  exports: [GatewayActions, GatewayVotes, CHAIN_CACHE],
})
export class GatewayActionsModule {}
