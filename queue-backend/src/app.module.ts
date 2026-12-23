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
import { HttpClientModule } from './common/http/shared/http-client.module';
import { UPSTREAM_TTLS } from './common/http/upstream-ttls';
import { BullModule } from '@nestjs/bullmq';
import { Queues } from './queue.types';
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
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BlockfrostModule } from './blockfrost/blockfrost.module';
import { OgImagesModule } from './og-images/og-images.module';
import { RuntimeConfigModule } from './runtime-config/runtime-config.module';

@Module({
  imports: [
    HttpClientModule.forRoot({ upstreamTtls: UPSTREAM_TTLS }),
    configModule(),
    RuntimeConfigModule,
    JobSchedulerModule,
    BlockfrostModule,
    BudgetUpstreamModule,
    OgImagesModule,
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
    BullModule.registerQueue({ name: Queues.BUDGET_SNAPSHOTS }),
    BullModule.registerQueue({ name: Queues.SITEMAP }),
    BullModule.registerQueue({ name: Queues.PROJECT_ACTIVITY }),
    BullModule.registerQueue({ name: Queues.WALLET_LINK_PROOF }),
    BullModule.registerQueue({ name: Queues.BUDGET_UPSTREAM_SYNC }),
    BullModule.registerQueue({ name: Queues.BUDGET_UPSTREAM_VOTERS }),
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
    BullBoardModule.forFeature({
      name: Queues.WALLET_LINK_PROOF,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.SITEMAP,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.PROJECT_ACTIVITY,
      adapter: BullMQAdapter,
    }),
    databaseModule(),
  ],
  providers: [
    BudgetSnapshotWorker,
    SitemapWorker,
    ProjectActivityWorker,
    WalletLinkProofWorker,
    BudgetUpstreamSyncStore,
    CertifiedFreezeStore,
    BudgetSyncAlertService,
    ClosePowersReader,
    BudgetUpstreamSyncWorker,
    BudgetUpstreamVotersStore,
    BudgetUpstreamVotersWorker,
  ],
})
export class AppModule {}
