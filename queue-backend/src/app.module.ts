import { BudgetSnapshotWorker } from './budget-snapshots/budget-snapshot.worker';
import { DelegatorStakeEpochWorker } from './workers/delegator-stake-epoch.worker';
import { DRepStakeEpochWorker } from './workers/drep-stake-epoch.worker';
import { PoolStakeSync } from './workers/pool-stake-sync';
import { PoolStakeHistory } from './governance/pool-stake-history';
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AppService } from './app.service';
import { BullModule } from '@nestjs/bullmq';
import { Queues } from './queue.types';
import {
  DEFAULT_ATTEMPTS,
  MAX_COMPLETED_JOB_AGE,
  MAX_COMPLETED_JOBS,
  MAX_FAILED_JOB_AGE,
  MAX_FAILED_JOBS,
} from './queue.constants';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DrepClaimWorker } from './workers/drep-claim.worker';
import { CommitteeStateWorker } from './workers/committee-state.worker';
import { StakeSyncWorker } from './workers/stake-sync.worker';
import { GovernanceSyncWorker } from './workers/governance-sync.worker';
import { DrepVotesSyncWorker } from './workers/drep-votes-sync.worker';
import { ProposalsSyncWorker } from './workers/proposals-sync.worker';
import { TimelineWatcherWorker } from './workers/timeline-watcher.worker';
import { WalletLinkProofWorker } from './wallet-link-proof/wallet-link-proof.worker';
import { Cip179IndexWorker } from './cip179/cip179-index.worker';
import { Cip179ChainSource } from './cip179/chain-source';
import { JobSchedulerModule } from './scheduler/job-scheduler.module';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BlockfrostModule } from './blockfrost/blockfrost.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GovernanceModule } from './governance/governance.module';
import { SyncTriggerController } from './sync-trigger.controller';

@Module({
  imports: [
    HttpModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.development', '.env.production'],
    }),
    JobSchedulerModule,
    BlockfrostModule,
    GovernanceModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('REDIS_HOST') || 'localhost',
          port: configService.get<number>('REDIS_PORT') || 6379,
          password: configService.get<string>('REDIS_PASSWORD'),
        },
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
    BullModule.registerQueue({
      name: Queues.DREP_CLAIM,
    }),
    BullModule.registerQueue({ name: Queues.COMMITTEE_STATE }),
    BullModule.registerQueue({ name: Queues.DREP_STAKE_EPOCH }),
    BullModule.registerQueue({ name: Queues.DELEGATOR_STAKE_EPOCH }),
    BullModule.registerQueue({
      name: Queues.STAKE_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.GOVERNANCE_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.DREP_VOTES_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.PROPOSALS_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.TIMELINE_WATCHER,
    }),
    BullModule.registerQueue({ name: Queues.WALLET_LINK_PROOF }),
    BullModule.registerQueue({ name: Queues.CIP179_INDEX }),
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
      name: Queues.DREP_CLAIM,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.STAKE_SYNC,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.GOVERNANCE_SYNC,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.DREP_VOTES_SYNC,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.PROPOSALS_SYNC,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.TIMELINE_WATCHER,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.WALLET_LINK_PROOF,
      adapter: BullMQAdapter,
    }),
    BullBoardModule.forFeature({
      name: Queues.CIP179_INDEX,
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
  controllers: [SyncTriggerController],
  providers: [
    AppService,
    BudgetSnapshotWorker,
    DrepClaimWorker,
    StakeSyncWorker,
    CommitteeStateWorker,
    DRepStakeEpochWorker,
    DelegatorStakeEpochWorker,
    PoolStakeSync,
    PoolStakeHistory,
    GovernanceSyncWorker,
    DrepVotesSyncWorker,
    ProposalsSyncWorker,
    TimelineWatcherWorker,
    WalletLinkProofWorker,
    Cip179ChainSource,
    Cip179IndexWorker,
  ],
})
export class AppModule {}
