import { Module } from '@nestjs/common';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import { CHAIN_CACHE, GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { GovernanceService } from 'src/governance/governance.service';
import { PublicGovernanceActionsController } from './governance-actions.controller';
import {
  MemoryChainCache,
  StrictGatewayActions,
  strictChainEpoch,
} from './strict-gateway';

const CHAIN_CACHE_MAX_BYTES = 16 * 1024 * 1024;

/**
 * The action readers of the app, without the rest of its governance modules:
 * those register the app's tables, use its Redis and read its live settings.
 */
@Module({
  imports: [BlockfrostModule],
  controllers: [PublicGovernanceActionsController],
  providers: [
    GovernanceActionsService,
    GatewayVotes,
    MetadataFetcher,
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
})
export class PublicGovernanceActionsModule {}
