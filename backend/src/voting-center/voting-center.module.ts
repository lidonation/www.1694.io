import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { AuthModule } from '../auth/auth.module';
import { DrepQueueController } from './drep-queue.controller';
import { DrepQueueService } from './drep-queue.service';

@Module({
  imports: [AuthModule, ActionSurveysModule],
  controllers: [DrepQueueController],
  providers: [DrepQueueService],
})
export class VotingCenterModule {}
