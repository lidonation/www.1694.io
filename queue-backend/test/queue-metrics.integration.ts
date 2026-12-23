/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/queue-metrics.integration.ts */
import assert from 'node:assert/strict';
import { Queue, QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
import { enqueueOgRender } from '../src/og-images/queue';
import { WORKER_METRICS } from '../src/queue.constants';
import { queueMetrics } from '../src/queues/queue-metrics';
import { RecurringRuns } from '../src/queues/recurring-runs';

const sample = (text: string, name: string) =>
  Number(
    text
      .split('\n')
      .find((line) => line.startsWith(`${name} `))
      ?.split(' ')[1],
  );

/** Lag, the failed total and the last success read real BullMQ state (#802, #807). */
async function main() {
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
  const connection = { host, port };
  const name = `queue-metrics-test-${Date.now()}`;
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  const redis = new Redis(connection);
  const runs = new RecurringRuns(redis, { getProviders: () => [] } as never);
  const read = () => queueMetrics(new Map([[name, queue]]), runs);
  const jobs = (state: string) =>
    `queue_jobs{queue="${name}",state="${state}"}`;
  const failed = `queue_failed_total{queue="${name}"}`;
  const lag = `queue_lag_seconds{queue="${name}"}`;
  const lastSuccess = (id: string) =>
    `recurring_job_last_success_timestamp_seconds{queue="${name}",schedule="${id}"}`;
  let worker: Worker | undefined;
  try {
    await events.waitUntilReady();
    // No worker yet: the oldest due render, not the newest, sets the lag.
    await enqueueOgRender(queue as never, 'drep', 'old', { throttleMs: 0 });
    await new Promise((done) => setTimeout(done, 1500));
    await enqueueOgRender(queue as never, 'drep', 'new', { throttleMs: 0 });
    await enqueueOgRender(queue as never, 'drep', 'later', {
      throttleMs: 3_600_000,
    });
    let text = await read();
    assert.equal(sample(text, jobs('waiting')), 2);
    assert.equal(sample(text, jobs('delayed')), 1);
    assert(sample(text, lag) >= 1, 'oldest waiting sets lag');

    // A delayed render past due with no worker to promote it is lag too.
    await queue.drain(true);
    await enqueueOgRender(queue as never, 'drep', 'due', { throttleMs: 200 });
    await new Promise((done) => setTimeout(done, 2500));
    text = await read();
    assert.equal(sample(text, jobs('waiting')), 0);
    assert(sample(text, lag) >= 2, 'overdue delayed is lag');

    // A promoted render's hold is not lag: BullMQ zeroes its `delay`.
    await queue.drain(true);
    await enqueueOgRender(queue as never, 'drep', 'held', { throttleMs: 3000 });
    await new Promise((done) => setTimeout(done, 3200));
    const [held] = await queue.getJobs(['delayed']);
    await held.promote();
    text = await read();
    assert.equal(sample(text, jobs('waiting')), 1);
    assert(sample(text, lag) < 2, 'hold counted as lag');

    // Failures are counted once per job, after its last attempt.
    worker = new Worker(
      name,
      async (job) => {
        if (job.name !== 'works') throw new Error('did no work');
      },
      { connection, concurrency: 2, metrics: WORKER_METRICS },
    );
    await queue.drain(true);
    for (const id of ['a', 'b'])
      await queue.add('og-render', { type: 'drep', id }, { attempts: 2 });
    await new Promise((done) => setTimeout(done, 2500));
    text = await read();
    assert.equal(sample(text, failed), 2);
    assert.equal(sample(text, lag), 0);

    // Two recurring jobs on one queue: only the one that works moves on.
    runs.follow(worker);
    for (const id of ['works', 'breaks']) {
      runs.watch(name, id, { every: 1000 });
      await queue.upsertJobScheduler(
        id,
        { every: 1000 },
        { name: id, opts: { attempts: 1 } },
      );
    }
    await redis.hset('recurring-jobs:last-success', {
      [`${name}/works`]: 1000,
      [`${name}/breaks`]: 1000,
    });
    await new Promise((done) => setTimeout(done, 2500));
    text = await read();
    assert(sample(text, lastSuccess('works')) > Date.now() / 1000 - 5);
    assert.equal(sample(text, lastSuccess('breaks')), 1);
    assert(sample(text, failed) > 2, 'a failed recurring run is counted');
    console.log('queue metrics integration: ok');
  } finally {
    await worker?.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await redis.hdel(
      'recurring-jobs:last-success',
      `${name}/works`,
      `${name}/breaks`,
    );
    redis.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
