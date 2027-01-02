import { Module } from '@nestjs/common';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import {
  CHAIN_CACHE,
  GatewayActions,
} from '../governance-core/governance/gateway-actions';
import { RedisChainCache } from '../governance-core/governance/redis-chain-cache';
import { GithubActivityStore } from './github-activity.store';
import { GithubActivityWorker } from './github-activity.worker';

/** What GitHub shows about the code in the registry. */
@Module({
  imports: [BlockfrostModule],
  providers: [
    GatewayActions,
    GithubActivityStore,
    GithubActivityWorker,
    MetadataFetcher,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
  ],
})
export class GithubActivityModule {}
