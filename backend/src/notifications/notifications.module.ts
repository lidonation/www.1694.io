import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { ScheduleModule } from '@nestjs/schedule';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';

import { AuthModule } from '../auth/auth.module';
import { VotingCenterNotices } from './voting-center-notices';
import { VotingCenterNoticesController } from './voting-center-notices.controller';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    AuthModule,
    BlockfrostModule,
    GatewayActionsModule,
  ],
  controllers: [NotificationsController, VotingCenterNoticesController],
  providers: [NotificationsService, VotingCenterNotices],
  exports: [VotingCenterNotices],
})
export class NotificationsModule {}
