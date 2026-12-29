import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';
import { GovernanceModule } from 'src/governance/governance.module';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityFundsService } from './entity-funds.service';

@Module({
  imports: [ConfigModule, GatewayActionsModule, GovernanceModule],
  providers: [EntityFundsService, CatalystProposalsService],
  exports: [EntityFundsService, CatalystProposalsService],
})
export class EntityFundsModule {}
