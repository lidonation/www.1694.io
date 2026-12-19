import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { ScheduleModule } from '@nestjs/schedule';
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
import { VoteLabels } from './vote-labels';
import {
  AdderNotificationsController,
  NotificationDiscordController,
  NotificationTelegramController,
} from './adder-notifications.controller';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    AuthModule,
    BlockfrostModule,
    GatewayActionsModule,
    VoterModule,
  ],
  controllers: [
    NotificationsController,
    VotingCenterNoticesController,
    NotificationSubscriptionsController,
    NotificationPreferencesController,
    AdderNotificationsController,
    NotificationTelegramController,
    NotificationDiscordController,
  ],
  providers: [
    NotificationsService,
    VotingCenterNotices,
    NotificationSubscriptions,
    NotificationPreferences,
    AdderNotifications,
    VoteLabels,
  ],
  exports: [VotingCenterNotices],
})
export class NotificationsModule {}
