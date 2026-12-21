/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/og-metrics.integration.ts */
import assert from 'node:assert/strict';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { OG_WORKER_OPTIONS } from '../src/og-images/og-images.worker';
import { ogQueueMetrics } from '../src/og-images/og-metrics';
import { enqueueOgRender } from '../src/og-images/queue';

const sample = (text: string, name: string) =>
  Number(
    text
      .split('\n')
      .find((line) => line.startsWith(`${name} `))
      ?.split(' ')[1],
  );

/** Lag and the failed total read real BullMQ state (#802). */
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
  const name = `og-metrics-test-${Date.now()}`;
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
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
    let text = await ogQueueMetrics(queue);
    assert.equal(sample(text, 'og_images_jobs{state="waiting"}'), 2);
    assert.equal(sample(text, 'og_images_jobs{state="delayed"}'), 1);
    assert(
      sample(text, 'og_images_lag_seconds') >= 1,
      'oldest waiting sets lag',
    );

    // A delayed render past due with no worker to promote it is lag too.
    await queue.drain(true);
    await enqueueOgRender(queue as never, 'drep', 'due', { throttleMs: 200 });
    await new Promise((done) => setTimeout(done, 2500));
    text = await ogQueueMetrics(queue);
    assert.equal(sample(text, 'og_images_jobs{state="waiting"}'), 0);
    assert(
      sample(text, 'og_images_lag_seconds') >= 2,
      'overdue delayed is lag',
    );

    // A promoted render's hold is not lag: BullMQ zeroes its `delay`.
    await queue.drain(true);
    await enqueueOgRender(queue as never, 'drep', 'held', { throttleMs: 3000 });
    await new Promise((done) => setTimeout(done, 3200));
    const [held] = await queue.getJobs(['delayed']);
    await held.promote();
    text = await ogQueueMetrics(queue);
    assert.equal(sample(text, 'og_images_jobs{state="waiting"}'), 1);
    assert(sample(text, 'og_images_lag_seconds') < 2, 'hold counted as lag');

    // Failures are counted once per job, after its last attempt.
    worker = new Worker(
      name,
      async () => {
        throw new Error('render failed');
      },
      { connection, ...OG_WORKER_OPTIONS },
    );
    await queue.drain(true);
    for (const id of ['a', 'b'])
      await queue.add('og-render', { type: 'drep', id }, { attempts: 2 });
    await new Promise((done) => setTimeout(done, 2500));
    text = await ogQueueMetrics(queue);
    assert.equal(sample(text, 'og_images_failed_total'), 2);
    assert.equal(sample(text, 'og_images_lag_seconds'), 0);
    console.log('og metrics integration: ok');
  } finally {
    await worker?.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
