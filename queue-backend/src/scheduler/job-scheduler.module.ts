import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { redisConnection } from '../common/redis-connection';
import { Queues } from '../queue.types';
import {
  JobSchedulerService,
  RETIRED_QUEUE_OPENER,
} from './job-scheduler.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: Queues.BUDGET_SNAPSHOTS }),
    BullModule.registerQueue({ name: Queues.WALLET_LINK_PROOF }),
    BullModule.registerQueue({ name: Queues.BUDGET_UPSTREAM_SYNC }),
    BullModule.registerQueue({ name: Queues.SITEMAP }),
    BullModule.registerQueue({ name: Queues.PROJECT_ACTIVITY }),
  ],
  providers: [
    JobSchedulerService,
    {
      provide: RETIRED_QUEUE_OPENER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => (name: string) =>
        new Queue(name, { connection: redisConnection(config) }),
    },
  ],
})
export class JobSchedulerModule {}
