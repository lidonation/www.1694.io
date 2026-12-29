import { Module } from '@nestjs/common';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { PublicGovernanceActionsController } from './governance-actions.controller';
import { PublicChainModule } from './public-chain.module';

/**
 * The action readers of the app, without the rest of its governance modules:
 * those register the app's tables, use its Redis and read its live settings.
 */
@Module({
  imports: [PublicChainModule],
  controllers: [PublicGovernanceActionsController],
  providers: [GovernanceActionsService, GatewayVotes],
})
export class PublicGovernanceActionsModule {}
