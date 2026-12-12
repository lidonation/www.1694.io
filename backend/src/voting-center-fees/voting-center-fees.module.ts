import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FeeStore } from './fee-store';
import { VotingCenterFeesController } from './voting-center-fees.controller';
import { VotingCenterFeesService } from './voting-center-fees.service';

@Module({
  imports: [AuthModule, BlockfrostModule, NotificationsModule],
  providers: [FeeStore, VotingCenterFeesService],
  controllers: [VotingCenterFeesController],
  exports: [VotingCenterFeesService],
})
export class VotingCenterFeesModule {}
