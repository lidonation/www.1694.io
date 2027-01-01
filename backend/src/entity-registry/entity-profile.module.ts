import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { GovernanceModule } from '../governance/governance.module';
import { EntityFundsModule } from './entity-funds.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityProfileController } from './entity-profile.controller';
import { EntityAwardsModule } from './entity-awards.module';
import { EntityBodyOfWorkService } from './entity-body-of-work.service';
import { EntityProfileService } from './entity-profile.service';
import { NetworkViewService } from './network-view.service';
import { FundingGroupsModule } from '../funding-groups/funding-groups.module';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';

@Module({
  imports: [
    ConfigModule,
    GatewayActionsModule,
    GovernanceModule,
    EntityFundsModule,
    EntityAwardsModule,
    FundingGroupsModule,
  ],
  controllers: [EntityProfileController],
  providers: [
    EntityProfileService,
    EntityBodyOfWorkService,
    NetworkViewService,
    SyncedProposalsReader,
  ],
})
export class EntityProfileModule {}
