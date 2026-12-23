import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { redisConnection } from '../common/redis-connection';
import { QueuesModule } from '../queues/queues.module';
import {
  JobSchedulerService,
  RETIRED_QUEUE_OPENER,
} from './job-scheduler.service';

@Module({
  imports: [QueuesModule],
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
