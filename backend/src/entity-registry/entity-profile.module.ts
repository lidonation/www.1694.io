import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { GovernanceModule } from '../governance/governance.module';
import { EntityFundsModule } from './entity-funds.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityProfileController } from './entity-profile.controller';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityAwardsService } from './entity-awards.service';
import { EntityProfileService } from './entity-profile.service';
import { FundingGroupsModule } from '../funding-groups/funding-groups.module';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';

@Module({
  imports: [
    ConfigModule,
    GatewayActionsModule,
    GovernanceModule,
    EntityFundsModule,
    FundingGroupsModule,
  ],
  controllers: [EntityProfileController],
  providers: [
    EntityProfileService,
    EntityAwardsService,
    CatalystProposalsService,
    SyncedProposalsReader,
  ],
})
export class EntityProfileModule {}
