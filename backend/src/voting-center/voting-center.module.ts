import { TeamVoteService } from './team/team-vote.service';
import { BallotController } from './ballot.controller';
import { SentimentReadController } from './action-sentiment-read/sentiment-read.controller';
import { SentimentReadService } from './action-sentiment-read/sentiment-read.service';
import { ConfigModule } from '@nestjs/config';
import { BallotService } from './ballot.service';
import { CommitteeReviewController } from './committee-review.controller';
import { CommitteeReviewService } from './committee-review.service';
import { Module } from '@nestjs/common';
import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { VotingCenterFeesModule } from '../voting-center-fees/voting-center-fees.module';
import { DrepReplyController } from './drep-reply.controller';
import { DrepReplyService } from './drep-reply.service';
import { DrepVoteController } from './drep-vote.controller';
import { DrepBatchController } from './drep-batch.controller';
import { NoteKeyAnnouncementController } from './note-key-announcement.controller';
import { RationaleController } from './rationale.controller';
import { DrepQueueController } from './drep-queue.controller';
import { DrepQueueService } from './drep-queue.service';
import { VoterModule } from '../voter/voter.module';
import { DelegatorRecordController } from './delegator-record.controller';
import { DelegatorRecordService } from './delegator-record.service';
import { RoleVoteController } from './role-votes/role-vote.controller';
import { RoleVoteService } from './role-votes/role-vote.service';
import { TeamDraftStore } from './team/team-draft.store';
import { TeamMembershipService } from './team/team-membership.service';
import { VotingCenterTeamController } from './team/team.controller';
import { NativeTeamSigningController } from './team/native-team-signing.controller';
import { NativeTeamSigningStore } from './team/native-team-signing.store';
import { AiModule } from '../ai/ai.module';
import { ConstitutionModule } from '../constitution/constitution.module';
import { RationaleAssistController } from './rationale-assist.controller';
import { RationaleAssistService } from './rationale-assist.service';

@Module({
  imports: [
    AuthModule,
    ConfigModule,
    VoterModule,
    ActionSurveysModule,
    IpfsModule,
    BlockfrostModule,
    VotingCenterFeesModule,
    NotificationsModule,
    GatewayActionsModule,
    AiModule,
    ConstitutionModule,
  ],
  controllers: [
    BallotController,
    SentimentReadController,
    CommitteeReviewController,
    DrepQueueController,
    DelegatorRecordController,
    RationaleController,
    RationaleAssistController,
    NoteKeyAnnouncementController,
    DrepVoteController,
    DrepBatchController,
    DrepReplyController,
    RoleVoteController,
    VotingCenterTeamController,
    NativeTeamSigningController,
  ],
  providers: [
    BallotService,
    SentimentReadService,
    CommitteeReviewService,
    DrepQueueService,
    DelegatorRecordService,
    DrepReplyService,
    RoleVoteService,
    TeamDraftStore,
    NativeTeamSigningStore,
    TeamMembershipService,
    TeamVoteService,
    RationaleAssistService,
  ],
})
export class VotingCenterModule {}
