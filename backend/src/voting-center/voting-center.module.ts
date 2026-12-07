import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { AuthModule } from '../auth/auth.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { VotingCenterFeesModule } from '../voting-center-fees/voting-center-fees.module';
import { DrepVoteController } from './drep-vote.controller';
import { RationaleController } from './rationale.controller';
import { DrepQueueController } from './drep-queue.controller';
import { DrepQueueService } from './drep-queue.service';

@Module({
  imports: [
    AuthModule,
    ActionSurveysModule,
    IpfsModule,
    VotingCenterFeesModule,
  ],
  controllers: [DrepQueueController, RationaleController, DrepVoteController],
  providers: [DrepQueueService],
})
export class VotingCenterModule {}
