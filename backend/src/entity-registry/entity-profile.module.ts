import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { GovernanceModule } from '../governance/governance.module';
import { EntityFundsModule } from './entity-funds.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityProfileController } from './entity-profile.controller';
import { EntityProfileService } from './entity-profile.service';

@Module({
  imports: [
    ConfigModule,
    GatewayActionsModule,
    GovernanceModule,
    EntityFundsModule,
  ],
  controllers: [EntityProfileController],
  providers: [EntityProfileService],
})
export class EntityProfileModule {}
