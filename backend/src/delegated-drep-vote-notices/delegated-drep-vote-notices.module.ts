import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DelegatedDrepVoteNotices } from './delegated-drep-vote-notices';

@Module({
  imports: [
    ActionSurveysModule,
    BlockfrostModule,
    GatewayActionsModule,
    NotificationsModule,
  ],
  providers: [DelegatedDrepVoteNotices],
})
export class DelegatedDrepVoteNoticesModule {}
