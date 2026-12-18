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
import { HttpModule } from '@nestjs/axios';
import { AppService } from './app.service';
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
import { ConfigModule, ConfigService } from '@nestjs/config';
import { WalletLinkProofWorker } from './wallet-link-proof/wallet-link-proof.worker';
import { JobSchedulerModule } from './scheduler/job-scheduler.module';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BlockfrostModule } from './blockfrost/blockfrost.module';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    HttpModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.development', '.env.production'],
    }),
    JobSchedulerModule,
    BlockfrostModule,
    BudgetUpstreamModule,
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
    BullModule.registerQueue({ name: Queues.WALLET_LINK_PROOF }),
    BullModule.registerQueue({ name: Queues.BUDGET_UPSTREAM_SYNC }),
    BullModule.registerQueue({ name: Queues.BUDGET_UPSTREAM_VOTERS }),
    BullBoardModule.forRoot({
      route: '/queues',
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
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      name: 'default',
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('DATABASE_HOST', 'web_db'),
        port: +configService.get('DATABASE_PORT', 5432),
        username: configService.get('DATABASE_USERNAME', 'voltaire'),
        password: configService.get('DATABASE_PASSWORD', 'postgres'),
        database: configService.get('DATABASE_NAME', '1694'),
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
  ],
  providers: [
    AppService,
    BudgetSnapshotWorker,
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
