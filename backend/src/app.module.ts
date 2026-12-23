import { EntityMessageDelivery } from './entity-messages/entity-message-delivery.service';
import { EntityDetailsModule } from './entity-details/entity-details.module';
import { DonorNamesModule } from './donor-names/donor-names.module';
import { OgImagesModule } from './og-images/og-images.module';
import { SitemapModule } from './sitemap/sitemap.module';
import { ProjectActivityModule } from './project-activity/project-activity.module';
import { EntityClaimsModule } from './entity-claims/entity-claims.module';
import { EntityWalletLinksModule } from './entity-wallet-links/entity-wallet-links.module';
import { CommunityFeedbackModule } from './community-feedback/community-feedback.module';
import { TranslationVolunteersModule } from './translation-volunteers/translation-volunteers.module';
import { EntityDisputesModule } from './entity-disputes/entity-disputes.module';
import { EntityReviewModule } from './entity-review/entity-review.module';
import { EntityProfileModule } from './entity-registry/entity-profile.module';
import { Module } from '@nestjs/common';
import { DrepModule } from './drep/drep.module';
import { NoteModule } from './note/note.module';
import { AttachmentModule } from './attachment/attachment.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DbModule } from './db.module';
import { HealthzModule } from './healthz/healthz.module';
import { AuthModule } from './auth/auth.module';
import { VotingCenterFeesModule } from './voting-center-fees/voting-center-fees.module';
import { ActionSurveysModule } from './action-surveys/action-surveys.module';
import { PlatformInputLocksModule } from './voting-center-fees/platform-input-locks';
import { VotingCenterModule } from './voting-center/voting-center.module';
import { VoterModule } from './voter/voter.module';
import { CommentsModule } from './comments/comments.module';
import { ReactionsModule } from './reactions/reactions.module';
import { ProposalsModule } from './proposals/proposals.module';
import { GovernanceActionsModule } from './governance-actions/governance-actions.module';
import { ConstitutionModule } from './constitution/constitution.module';
import { MiscellaneousModule } from './miscellaneous/miscellaneous.module';
import { NotificationsModule } from './notifications/notifications.module';
import { GovernanceActionNoticesModule } from './governance-action-notices/governance-action-notices.module';
import { DRepDelegationNoticesModule } from './drep-delegation-notices/drep-delegation-notices.module';
import { DelegatedDrepVoteNoticesModule } from './delegated-drep-vote-notices/delegated-drep-vote-notices.module';
import { BlockfrostModule } from './blockfrost/blockfrost.module';
import { ActionsProposalsModule } from './actions-proposals/actions-proposals.module';
import { MetricsModule } from './proposal-metrics/metrics-module';
import { QueueModule } from './queue/queue.module';
import { HttpClientModule } from './common/http/shared/http-client.module';
import { UPSTREAM_TTLS } from './common/http/upstream-ttls';
import { RepositoryModule } from './repository/repository.module';
import { IpfsModule } from './ipfs/ipfs.module';
import { GovernanceModule } from './governance/governance.module';
import { JwtModule } from '@nestjs/jwt';
import { validateEnv } from './common/validation/env.schema';
import { HistoryModule } from './cip-history/history.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { EntitiesModule } from './entity-registry/entities.module';
import { FundingGroupsModule } from './funding-groups/funding-groups.module';
import { RuntimeConfigModule } from './runtime-config/runtime-config.module';
import { HandleModule } from './handles/handle.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.development', '.env.production'],
      validate: validateEnv,
    }),
    HttpClientModule.forRoot({ upstreamTtls: UPSTREAM_TTLS }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global: true,
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET', 'secretKey'),
        signOptions: { expiresIn: '1d' },
        global: true,
      }),
    }),
    AnalyticsModule,
    DonorNamesModule,
    OgImagesModule,
    SitemapModule,
    ProjectActivityModule,
    FundingGroupsModule,
    EntityProfileModule,
    EntityReviewModule,
    EntityClaimsModule,
    EntityWalletLinksModule,
    EntityDetailsModule,
    EntityDisputesModule,
    TranslationVolunteersModule,
    CommunityFeedbackModule,
    EntitiesModule,
    HistoryModule,
    DbModule,
    RuntimeConfigModule,
    HandleModule,
    RepositoryModule,
    GovernanceModule,
    DrepModule,
    NoteModule,
    AttachmentModule,
    HealthzModule,
    AuthModule,
    PlatformInputLocksModule,
    VotingCenterFeesModule,
    ActionSurveysModule,
    VotingCenterModule,
    VoterModule,
    CommentsModule,
    ReactionsModule,
    ProposalsModule,
    GovernanceActionsModule,
    ConstitutionModule,
    MiscellaneousModule,
    NotificationsModule,
    GovernanceActionNoticesModule,
    DRepDelegationNoticesModule,
    DelegatedDrepVoteNoticesModule,
    BlockfrostModule,
    IpfsModule,
    ActionsProposalsModule,
    MetricsModule,
    QueueModule,
  ],
  controllers: [],
  providers: [EntityMessageDelivery],
})
export class AppModule {}
