/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/og-watch.integration.ts */
import assert from 'node:assert/strict';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { OgWatchState } from '../src/og-images/og-watch.state';
import { runOgWatch, type OgWatch } from '../src/og-images/watch/og-watch';

/** Share image watchers on real Redis: one change adds one render, whichever pod runs (#813). */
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
  const prefix = `og-watch-test-${Date.now()}`;
  const queue = new Queue('og-images', { connection: { host, port }, prefix });
  const connections: Redis[] = [];
  let prints: Record<string, string> = { a: '1', b: '1' };
  // Every pod has its own connection and shares nothing else.
  const pod = () => {
    const redis = new Redis({ host, port, keyPrefix: `${prefix}:` });
    connections.push(redis);
    const state = new OgWatchState(redis);
    const watch: OgWatch = {
      type: 'survey',
      throttleMs: 60_000,
      observe: () =>
        Promise.resolve({
          current: new Map(
            Object.entries(prints).map(([id, print]) => [id, { print }]),
          ),
        }),
    };
    return {
      state,
      run: () => runOgWatch(watch, state, queue),
    };
  };
  const waiting = async () =>
    (await queue.getDelayed())
      .map((job) => (job.data as { id: string }).id)
      .sort();
  try {
    const [first, second] = [pod(), pod()];
    assert.equal((await first.run()).queued, 0, 'the first view is a baseline');
    prints = { a: '2', b: '1' };
    assert.equal((await second.run()).queued, 1);
    assert.equal(
      (await first.run()).queued,
      0,
      'the other pod sees it as done',
    );
    assert.deepEqual(await waiting(), ['a'], 'one change adds one render');

    prints = { a: '2', b: '1', c: '1' };
    assert.equal((await pod().run()).queued, 1, 'a restarted pod catches up');
    assert.deepEqual(await waiting(), ['a', 'c'], 'without a full redraw');

    prints = {};
    await first.run();
    assert.equal((await second.state.seen('survey'))?.size, 0);
    prints = { d: '1' };
    assert.equal(
      (await second.run()).queued,
      1,
      'an empty view is still a view',
    );

    assert.equal(await first.state.sweptEpoch('drep'), null);
    await first.state.saveSweptEpoch('drep', 611);
    assert.equal(await second.state.sweptEpoch('drep'), 611);
    assert.equal(await second.state.sweptEpoch('voter'), null);
    console.log('og watch integration: ok');
  } finally {
    await queue.obliterate({ force: true });
    await queue.close();
    const [redis] = connections;
    await redis.del('og-watch:seen', 'og-watch:swept-epoch');
    for (const connection of connections) connection.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
