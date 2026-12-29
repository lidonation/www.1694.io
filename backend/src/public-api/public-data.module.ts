import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DelegationAnalyticsService } from 'src/analytics/delegation-analytics.service';
import { DRepAnalyticsService } from 'src/analytics/drep-analytics.service';
import { GatewayDelegationCounts } from 'src/analytics/gateway-delegation-counts';
import { GatewayDelegationMovements } from 'src/analytics/gateway-delegation-movements';
import { GatewayDelegationSizes } from 'src/analytics/gateway-delegation-sizes';
import { GatewayDelegationStake } from 'src/analytics/gateway-delegation-stake';
import { GatewayDRepDistribution } from 'src/analytics/gateway-drep-distribution';
import { GatewayTreasury } from 'src/analytics/gateway-treasury';
import { GovernanceActionAnalyticsService } from 'src/analytics/governance-action-analytics.service';
import { VotingBodiesAnalyticsService } from 'src/analytics/voting-bodies-analytics.service';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { ConstitutionComparisons } from 'src/constitution/constitution-comparisons.service';
import { ConstitutionLedgerService } from 'src/constitution/constitution-ledger.service';
import { ConstitutionTexts } from 'src/constitution/constitution-texts.service';
import { ConstitutionService } from 'src/constitution/constitution.service';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import { CHAIN_CACHE, GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { GovernanceService } from 'src/governance/governance.service';
import { ProposalVotesService } from 'src/proposals/proposal-votes.service';
import { RuntimeConfigService } from 'src/runtime-config/runtime-config.service';
import { PublicAnalyticsController } from './analytics.controller';
import { PublicConstitutionController } from './constitution.controller';
import { PublicDRepsController } from './dreps.controller';
import { PublicGovernanceActionsController } from './governance-actions.controller';
import { deployedSettings } from './public-api.settings';
import {
  MemoryChainCache,
  StrictGatewayActions,
  strictChainEpoch,
} from './strict-gateway';

const CHAIN_CACHE_MAX_BYTES = 16 * 1024 * 1024;

/**
 * The readers of the app, without its own modules: those register the app's
 * tables, use its Redis and read its live settings.
 */
@Module({
  imports: [BlockfrostModule],
  controllers: [
    PublicGovernanceActionsController,
    PublicDRepsController,
    PublicConstitutionController,
    PublicAnalyticsController,
  ],
  providers: [
    GovernanceActionsService,
    GatewayVotes,
    ProposalVotesService,
    MetadataFetcher,
    ConstitutionService,
    ConstitutionLedgerService,
    ConstitutionTexts,
    ConstitutionComparisons,
    GovernanceActionAnalyticsService,
    VotingBodiesAnalyticsService,
    DRepAnalyticsService,
    DelegationAnalyticsService,
    GatewayTreasury,
    GatewayDRepDistribution,
    GatewayDelegationCounts,
    GatewayDelegationMovements,
    GatewayDelegationSizes,
    GatewayDelegationStake,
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
    {
      provide: RuntimeConfigService,
      inject: [ConfigService],
      useFactory: deployedSettings,
    },
  ],
})
export class PublicDataModule {}
