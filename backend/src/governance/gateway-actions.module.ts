import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { CHAIN_CACHE, GatewayActions } from './gateway-actions';
import { RedisChainCache } from './redis-chain-cache';

@Module({
  imports: [ConfigModule, BlockfrostModule],
  providers: [
    GatewayActions,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
  ],
  exports: [GatewayActions],
})
export class GatewayActionsModule {}
