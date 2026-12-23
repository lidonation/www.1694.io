/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/queue-dashboard.integration.ts */
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule, Processor, WorkerHost } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { Queue } from 'bullmq';
import { WORKER_METRICS } from '../src/queue.constants';
import { Queues } from '../src/queue.types';
import { QUEUE_LIST } from '../src/queues/queue-list';
import { ALL_QUEUES } from '../src/queues/queue-metrics';
import { QueuesModule } from '../src/queues/queues.module';
import { RecurringRuns } from '../src/queues/recurring-runs';

const port = Number(process.env.QUOTA_TEST_REDIS_PORT);
assert(
  Number.isInteger(port) && port > 1024,
  'Requires explicit isolated Redis port',
);
const host = process.env.QUOTA_TEST_REDIS_HOST || '127.0.0.1';
assert(
  host === '127.0.0.1' || (process.env.CI === 'true' && host === 'redis'),
  'Requires isolated local or CI Redis',
);

@Processor(Queues.SITEMAP, { metrics: WORKER_METRICS })
class BrokenWorker extends WorkerHost {
  process(): Promise<void> {
    return Promise.reject(new Error('failed on purpose'));
  }
}

@Processor(Queues.PROJECT_ACTIVITY, { metrics: WORKER_METRICS })
class WorkingWorker extends WorkerHost {
  process() {
    return Promise.resolve({ changes: 1 });
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      ignoreEnvVars: true,
      load: [() => ({ REDIS_HOST: host, REDIS_PORT: port })],
    }),
    BullModule.forRoot({ connection: { host, port } }),
    BullBoardModule.forRoot({ route: '/', adapter: ExpressAdapter }),
    QueuesModule,
  ],
  providers: [BrokenWorker, WorkingWorker],
})
class DashboardApp {}

type Board = {
  queues: {
    name: string;
    displayName?: string;
    counts: Record<string, number>;
    jobs: { name: string; failedReason?: string }[];
  }[];
};

/** A job that fails on purpose shows on the dashboard and in the metrics (#807). */
async function main() {
  const app = await NestFactory.create(DashboardApp, { logger: ['error'] });
  const queues = app.get<ReadonlyMap<string, Queue>>(ALL_QUEUES);
  const runs = app.get(RecurringRuns);
  const recurring = [
    { queue: Queues.SITEMAP, id: 'broken', name: 'sitemap-job' },
    {
      queue: Queues.PROJECT_ACTIVITY,
      id: 'fine',
      name: 'project-activity-job',
    },
  ];
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    for (const { queue, id, name } of recurring) {
      runs.watch(queue, id, { every: 500 });
      await queues.get(queue).upsertJobScheduler(id, { every: 500 }, { name });
    }
    const metrics = async () => (await fetch(`${url}/metrics`)).text();
    const value = (text: string, series: string) => {
      const line = text.split('\n').find((row) => row.startsWith(`${series} `));
      assert(line, `${series} is missing`);
      return Number(line.split(' ')[1]);
    };
    const success = (queue: string, id: string) =>
      `recurring_job_last_success_timestamp_seconds{queue="${queue}",schedule="${id}"}`;
    const before = await metrics();
    await sleep(3000);
    const after = await metrics();
    const moved = (queue: string, id: string) =>
      value(after, success(queue, id)) - value(before, success(queue, id));
    assert.equal(moved(Queues.SITEMAP, 'broken'), 0);
    assert(moved(Queues.PROJECT_ACTIVITY, 'fine') >= 1);
    assert(value(after, `queue_failed_total{queue="${Queues.SITEMAP}"}`) > 0);

    const response = await fetch(
      `${url}/api/queues?activeQueue=${Queues.SITEMAP}&status=failed&page=1`,
    );
    const board = (await response.json()) as Board;
    assert.deepEqual(
      board.queues.map(({ name }) => name).sort(),
      QUEUE_LIST.map(({ name }) => name).sort(),
    );
    const sitemap = board.queues.find(({ name }) => name === 'sitemap');
    assert.equal(sitemap.displayName, 'Sitemap');
    assert(sitemap.counts.failed > 0, 'the failed job is counted');
    assert.equal(sitemap.jobs[0].name, 'Build the sitemap');
    assert.equal(sitemap.jobs[0].failedReason, 'failed on purpose');
    console.log('queue dashboard integration: ok');
  } finally {
    for (const { queue, id } of recurring) {
      await queues.get(queue).obliterate({ force: true });
      await runs.forget(queue, id);
    }
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
