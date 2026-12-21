/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/og-dedupe.integration.ts */
import assert from 'node:assert/strict';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { enqueueOgRender, OG_RENDER_JOB } from '../src/og-images/queue';

/** Ten change events for one object inside the throttle window render once (#793). */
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
  const name = `og-dedupe-test-${Date.now()}`;
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  const rendered: string[] = [];
  const worker = new Worker(
    name,
    async (job) => {
      assert.equal(job.name, OG_RENDER_JOB);
      rendered.push(`${job.data.type}/${job.data.id}`);
    },
    { connection },
  );
  try {
    await events.waitUntilReady();
    for (let i = 0; i < 10; i++)
      await enqueueOgRender(queue as never, 'governance-action', 'tx#0', {
        throttleMs: 1500,
      });
    await enqueueOgRender(queue as never, 'governance-action', 'tx#1', {
      throttleMs: 1500,
    });
    await new Promise((done) => setTimeout(done, 4000));
    assert.deepEqual(rendered.sort(), [
      'governance-action/tx#0',
      'governance-action/tx#1',
    ]);
    // Once the render has run, the next change event queues a fresh one.
    await enqueueOgRender(queue as never, 'governance-action', 'tx#0', {
      throttleMs: 0,
    });
    await new Promise((done) => setTimeout(done, 1500));
    assert.equal(rendered.length, 3, 'a later change renders again');
    console.log('og dedupe integration: ok');
  } finally {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
