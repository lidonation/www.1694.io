import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service';
import { BullModule } from '@nestjs/bullmq';
import { Queues } from './queue.types';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_ATTEMPTS,
  MAX_COMPLETED_JOB_AGE,
  MAX_COMPLETED_JOBS,
  MAX_FAILED_JOB_AGE,
  MAX_FAILED_JOBS,
} from './queue.constants';
import { DRepClaimQueueEvents } from './listeners/queue.events';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GovernanceModule } from '../governance/governance.module';
import { redisConnectionOptions } from '../common/redis-connection';
import { DELEGATION_STAKE_HISTORY_QUEUE } from '../analytics/delegation-stake-history';
import { DelegationStakeHistoryWorker } from '../analytics/delegation-stake-history.worker';
import { TREASURY_HISTORY_QUEUE } from '../treasury/treasury-history.types';
import { TreasuryHistoryWorker } from '../treasury/treasury-history.worker';
import { VoterModule } from '../voter/voter.module';

@Global()
@Module({
  imports: [
    BlockfrostModule,
    GovernanceModule,
    VoterModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: redisConnectionOptions(configService),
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
    BullModule.registerQueue(
      { name: Queues.DREP_CLAIM },
      { name: TREASURY_HISTORY_QUEUE },
      { name: DELEGATION_STAKE_HISTORY_QUEUE },
    ),
  ],
  controllers: [],
  providers: [
    QueueService,
    DRepClaimQueueEvents,
    TreasuryHistoryWorker,
    DelegationStakeHistoryWorker,
  ],
  exports: [QueueService],
})
export class QueueModule {}
