import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoveryModule } from '@nestjs/core';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { failFastRedis } from '../common/fail-fast-redis';
import { QueueBoardAdapter } from './queue-board.adapter';
import { QUEUE_LIST } from './queue-list';
import {
  ALL_QUEUES,
  MCP_USAGE_REDIS,
  QueueMetricsController,
} from './queue-metrics';
import { RECURRING_RUNS_REDIS, RecurringRuns } from './recurring-runs';

const names = QUEUE_LIST.map(({ name }) => name);
const queues = BullModule.registerQueue(...names.map((name) => ({ name })));

/** Registers every listed queue once, for its worker, the scheduler, the dashboard and the metrics. */
@Global()
@Module({
  imports: [
    DiscoveryModule,
    queues,
    BullBoardModule.forFeature(
      ...names.map((name) => ({ name, adapter: QueueBoardAdapter })),
    ),
  ],
  controllers: [QueueMetricsController],
  providers: [
    RecurringRuns,
    {
      provide: ALL_QUEUES,
      inject: names.map((name) => getQueueToken(name)),
      useFactory: (...all: Queue[]) =>
        new Map(names.map((name, index) => [name, all[index]])),
    },
    {
      provide: RECURRING_RUNS_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => failFastRedis(config),
    },
    {
      provide: MCP_USAGE_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => failFastRedis(config, 'limits'),
    },
  ],
  exports: [queues, ALL_QUEUES, RecurringRuns, RECURRING_RUNS_REDIS],
})
export class QueuesModule implements OnModuleDestroy {
  constructor(
    @Inject(RECURRING_RUNS_REDIS) private readonly redis: Redis,
    @Inject(MCP_USAGE_REDIS) private readonly mcpUsage: Redis,
  ) {}

  onModuleDestroy() {
    this.redis.disconnect();
    this.mcpUsage.disconnect();
  }
}
