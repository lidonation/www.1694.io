import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { GovernanceModule } from '../governance/governance.module';
import { EntityAwardsService } from './entity-awards.service';
import { EntityFundsModule } from './entity-funds.module';

@Module({
  imports: [
    ConfigModule,
    GatewayActionsModule,
    GovernanceModule,
    EntityFundsModule,
  ],
  providers: [EntityAwardsService],
  exports: [EntityAwardsService],
})
export class EntityAwardsModule {}
