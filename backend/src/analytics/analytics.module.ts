import { Module } from '@nestjs/common';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { GatewayDelegationCounts } from './gateway-delegation-counts';
import { GatewayDelegationStake } from './gateway-delegation-stake';
import { GatewayDelegationSizes } from './gateway-delegation-sizes';
import { GatewayDelegationMovements } from './gateway-delegation-movements';
import { GatewayTreasuryDonations } from './gateway-treasury-donations';
import { GatewayTreasuryFlow } from './gateway-treasury-flow';
import { GatewayTreasury } from './gateway-treasury';
import { GatewayDRepDistribution } from './gateway-drep-distribution';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import { DRepVotingPowerHistoryController } from './drep-voting-power-history.controller';
import { DRepVotingPowerHistoryService } from './drep-voting-power-history.service';

import { DRepPopulationController } from './drep-population.controller';
import { EarlyTreasuryPaymentsController } from './early-treasury-payments.controller';
import { EarlyTreasuryPaymentsService } from './early-treasury-payments.service';
import { WalletEarlyPaymentsController } from './wallet-early-payments.controller';

@Module({
  imports: [BlockfrostModule, GatewayActionsModule],
  exports: [EarlyTreasuryPaymentsService, GatewayTreasuryDonations],
  controllers: [
    AnalyticsController,
    DRepVotingPowerHistoryController,
    DRepPopulationController,
    EarlyTreasuryPaymentsController,
    WalletEarlyPaymentsController,
  ],
  providers: [
    AnalyticsService,
    GatewayTreasury,
    GatewayTreasuryFlow,
    GatewayTreasuryDonations,
    GatewayDelegationStake,
    GatewayDelegationSizes,
    GatewayDelegationMovements,
    GatewayDelegationCounts,
    GatewayDRepDistribution,
    DelegationAnalyticsService,
    DRepAnalyticsService,
    DRepVotingPowerHistoryService,
    EarlyTreasuryPaymentsService,
    GovernanceActionAnalyticsService,
    VotingBodiesAnalyticsService,
  ],
})
export class AnalyticsModule {}
