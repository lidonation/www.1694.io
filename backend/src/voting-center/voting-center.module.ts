import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { VotingCenterFeesModule } from '../voting-center-fees/voting-center-fees.module';
import { DrepVoteController } from './drep-vote.controller';
import { NoteKeyAnnouncementController } from './note-key-announcement.controller';
import { RationaleController } from './rationale.controller';
import { DrepQueueController } from './drep-queue.controller';
import { DrepQueueService } from './drep-queue.service';
import { VoterModule } from '../voter/voter.module';
import { DelegatorRecordController } from './delegator-record.controller';
import { DelegatorRecordService } from './delegator-record.service';

@Module({
  imports: [
    AuthModule,
    VoterModule,
    ActionSurveysModule,
    IpfsModule,
    BlockfrostModule,
    VotingCenterFeesModule,
  ],
  controllers: [
    DrepQueueController,
    DelegatorRecordController,
    RationaleController,
    NoteKeyAnnouncementController,
    DrepVoteController,
  ],
  providers: [DrepQueueService, DelegatorRecordService],
})
export class VotingCenterModule {}
