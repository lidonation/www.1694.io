import { BudgetSyncAlertService } from './budget-upstream-sync/budget-sync-alert.service';
import { CertifiedFreezeStore } from './budget-upstream-sync/certified-freeze.store';
import { ClosePowersReader } from './budget-upstream-sync/close-powers.reader';
import { BudgetUpstreamModule } from './budget-upstream/budget-upstream.module';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync/budget-upstream-sync.store';
import { BudgetUpstreamSyncWorker } from './budget-upstream-sync/budget-upstream-sync.worker';
import { BudgetUpstreamVotersStore } from './budget-upstream-voters/budget-upstream-voters.store';
import { BudgetUpstreamVotersWorker } from './budget-upstream-voters/budget-upstream-voters.worker';
import { BudgetSnapshotWorker } from './budget-snapshots/budget-snapshot.worker';
import { Module } from '@nestjs/common';
import { SitemapWorker } from './sitemap/sitemap.worker';
import { ProjectActivityWorker } from './project-activity/project-activity.worker';
import { GithubActivityStore } from './github-activity/github-activity.store';
import { GithubActivityWorker } from './github-activity/github-activity.worker';
import { CatalystStore } from './catalyst/catalyst.store';
import { CatalystWorker } from './catalyst/catalyst.worker';
import { RepositoryUsageStore } from './repository-usage/repository-usage.store';
import { RepositoryUsageWorker } from './repository-usage/repository-usage.worker';
import { LeaderboardStore } from './leaderboard/leaderboard.store';
import { LeaderboardWorker } from './leaderboard/leaderboard.worker';
import { HttpClientModule } from './common/http/shared/http-client.module';
import { UPSTREAM_TTLS } from './common/http/upstream-ttls';
import { BullModule } from '@nestjs/bullmq';
import { redisConnection } from './common/redis-connection';
import {
  DEFAULT_ATTEMPTS,
  MAX_COMPLETED_JOB_AGE,
  MAX_COMPLETED_JOBS,
  MAX_FAILED_JOB_AGE,
  MAX_FAILED_JOBS,
} from './queue.constants';
import { ConfigService } from '@nestjs/config';
import { configModule, databaseModule } from './common/database-options';
import { WalletLinkProofWorker } from './wallet-link-proof/wallet-link-proof.worker';
import { JobSchedulerModule } from './scheduler/job-scheduler.module';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { QueuesModule } from './queues/queues.module';
import { BlockfrostModule } from './blockfrost/blockfrost.module';
import { NoticesModule } from './notices/notices.module';
import { SurveyPublisherModule } from './survey-publisher/survey-publisher.module';
import { OgImagesModule } from './og-images/og-images.module';
import {
  EntityMailWorker,
  FeedbackExpiryWorker,
  FeedbackMailWorker,
} from './mail/mail.workers';
import { UpkeepModule } from './upkeep/upkeep.module';
import { TreasurySundaeModule } from './treasury-sundae/treasury-sundae.module';
import { TreasuryTrackingModule } from './treasury-tracking/treasury-tracking.module';
import { RuntimeConfigModule } from './runtime-config/runtime-config.module';
import {
  DiscordWorker,
  EmailWorker,
  SignalRepliesWorker,
  PushWorker,
  SignalWorker,
  TelegramWorker,
} from './notifications/chat.workers';

@Module({
  imports: [
    HttpClientModule.forRoot({ upstreamTtls: UPSTREAM_TTLS }),
    configModule(),
    RuntimeConfigModule,
    QueuesModule,
    JobSchedulerModule,
    BlockfrostModule,
    BudgetUpstreamModule,
    OgImagesModule,
    NoticesModule,
    UpkeepModule,
    TreasuryTrackingModule,
    TreasurySundaeModule,
    SurveyPublisherModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: redisConnection(configService),
        defaultJobOptions: {
          removeOnComplete: {
            age: MAX_COMPLETED_JOB_AGE,
            count: MAX_COMPLETED_JOBS,
          },
          removeOnFail: {
            age: MAX_FAILED_JOB_AGE,
            count: MAX_FAILED_JOBS,
          },
          attempts: DEFAULT_ATTEMPTS,
        },
      }),
    }),
    BullBoardModule.forRoot({
      route: '/',
      adapter: ExpressAdapter,
      boardOptions: {
        uiConfig: {
          boardTitle: 'Queue Dashboard',
          pollingInterval: {
            showSetting: false,
            forceInterval: 1000, // 1 second
          },
        },
      },
    }),
    databaseModule(),
  ],
  providers: [
    BudgetSnapshotWorker,
    SitemapWorker,
    ProjectActivityWorker,
    GithubActivityStore,
    GithubActivityWorker,
    RepositoryUsageStore,
    RepositoryUsageWorker,
    LeaderboardStore,
    LeaderboardWorker,
    CatalystStore,
    CatalystWorker,
    WalletLinkProofWorker,
    BudgetUpstreamSyncStore,
    CertifiedFreezeStore,
    BudgetSyncAlertService,
    ClosePowersReader,
    BudgetUpstreamSyncWorker,
    BudgetUpstreamVotersStore,
    BudgetUpstreamVotersWorker,
    TelegramWorker,
    DiscordWorker,
    SignalWorker,
    PushWorker,
    SignalRepliesWorker,
    EmailWorker,
    EntityMailWorker,
    FeedbackMailWorker,
    FeedbackExpiryWorker,
  ],
})
export class AppModule {}
