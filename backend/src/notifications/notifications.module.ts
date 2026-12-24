import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';

import { AuthModule } from '../auth/auth.module';
import { VotingCenterNotices } from './voting-center-notices';
import { VotingCenterNoticesController } from './voting-center-notices.controller';
import { NotificationSubscriptions } from './notification-subscriptions';
import { NotificationSubscriptionsController } from './notification-subscriptions.controller';
import { VoterModule } from '../voter/voter.module';
import { NotificationPreferences } from './notification-preferences';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { AdderNotifications } from './adder-notifications';
import { EmailNotificationsController } from './email-notifications.controller';
import { PushNotificationsController } from './push-notifications.controller';
import {
  AdderNotificationsController,
  NotificationDiscordController,
  chatChannelControllers,
} from './adder-notifications.controller';

@Module({
  imports: [AuthModule, BlockfrostModule, GatewayActionsModule, VoterModule],
  controllers: [
    NotificationsController,
    VotingCenterNoticesController,
    NotificationSubscriptionsController,
    NotificationPreferencesController,
    AdderNotificationsController,
    NotificationDiscordController,
    EmailNotificationsController,
    PushNotificationsController,
    ...chatChannelControllers,
  ],
  providers: [
    NotificationsService,
    VotingCenterNotices,
    NotificationSubscriptions,
    NotificationPreferences,
    AdderNotifications,
  ],
  exports: [VotingCenterNotices],
})
export class NotificationsModule {}
