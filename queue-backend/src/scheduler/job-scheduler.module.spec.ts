import { getQueueToken } from '@nestjs/bullmq';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { expect, it, vi } from 'vitest';
import { QUEUE_LIST } from '../queues/queue-list';
import { JobSchedulerModule } from './job-scheduler.module';
import { JobSchedulerService } from './job-scheduler.service';

it('provides every queue the scheduler injects, so the app can boot', async () => {
  const builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      BullBoardModule.forRoot({ route: '/', adapter: ExpressAdapter }),
      JobSchedulerModule,
    ],
  });
  // Overrides only replace registered queues, so a missing one still fails.
  for (const { name } of QUEUE_LIST) {
    builder.overrideProvider(getQueueToken(name)).useValue({
      getJobSchedulers: vi.fn().mockResolvedValue([]),
      remove: vi.fn(),
      removeJobScheduler: vi.fn(),
      setGlobalConcurrency: vi.fn(),
      upsertJobScheduler: vi.fn(),
    });
  }

  const module = await builder.compile();

  expect(module.get(JobSchedulerService)).toBeInstanceOf(JobSchedulerService);
});
