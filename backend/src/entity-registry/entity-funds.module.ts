import { Module } from '@nestjs/common';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';
import { GovernanceModule } from 'src/governance/governance.module';
import { EntityFundsService } from './entity-funds.service';

@Module({
  imports: [GatewayActionsModule, GovernanceModule],
  providers: [EntityFundsService],
  exports: [EntityFundsService],
})
export class EntityFundsModule {}
