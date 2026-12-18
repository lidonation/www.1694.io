import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { GovernanceActionNotices } from './governance-action-notices';

// Kept out of NotificationsModule: surveys depend on fees, which depend on notifications.
@Module({
  imports: [
    ActionSurveysModule,
    BlockfrostModule,
    GatewayActionsModule,
    NotificationsModule,
  ],
  providers: [GovernanceActionNotices],
})
export class GovernanceActionNoticesModule {}
