/** Dedicated loopback Redis ONLY: QUOTA_TEST_REDIS_PORT=56439 pnpm exec ts-node test/recurring-jobs.integration.ts */
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Queue, Worker } from 'bullmq';
import { INTERVAL_COMPLETED_JOBS } from '../src/queue.constants';
import { Queues } from '../src/queue.types';
import {
  JobSchedulerService,
  type RecurringJob,
} from '../src/scheduler/job-scheduler.service';

const EVERY_MS = 100;

const interval = (id: string): RecurringJob => ({
  queue: Queues.WALLET_LINK_PROOF,
  id,
  name: `${id}-job`,
  every: EVERY_MS,
  data: {},
  opts: {},
});

/** Interval schedules on real Redis: registered once, cleaned up, never overlapping (#806). */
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
  const options = {
    connection: { host, port },
    prefix: `recurring-jobs-test-${Date.now()}`,
  };
  const open = (name: string) => new Queue(name, options);
  const queues = [
    Queues.BUDGET_SNAPSHOTS,
    Queues.WALLET_LINK_PROOF,
    Queues.BUDGET_UPSTREAM_SYNC,
    Queues.SITEMAP,
    Queues.PROJECT_ACTIVITY,
  ].map(open);
  const queue = queues[1];
  // Each pod start builds its own scheduler over the same Redis.
  const start = (jobs: RecurringJob[]) =>
    new JobSchedulerService(
      new Map(queues.map((scheduled) => [scheduled.name, scheduled])),
      { watch: () => undefined, forget: () => Promise.resolve() },
      open,
    ).scheduleRecurringJobs(jobs);
  const scheduled = async () =>
    (await queue.getJobSchedulers()).map(({ key }) => key).sort();
  const pending = async () => {
    const counts = await queue.getJobCounts('delayed', 'waiting');
    return counts.delayed + counts.waiting;
  };

  let running = 0;
  let mostAtOnce = 0;
  let slowMs = EVERY_MS * 5;
  const ranOn = new Set<string>();
  const pod = (name: string) =>
    new Worker(
      Queues.WALLET_LINK_PROOF,
      async () => {
        mostAtOnce = Math.max(mostAtOnce, ++running);
        ranOn.add(name);
        await sleep(slowMs);
        running--;
      },
      options,
    );
  const workers: Worker[] = [];
  try {
    await start([interval('kept'), interval('dropped')]);
    assert.deepEqual(await scheduled(), ['dropped', 'kept']);

    // Two pods restarting together, on a release without the second job.
    await Promise.all([start([interval('kept')]), start([interval('kept')])]);
    assert.deepEqual(await scheduled(), ['kept']);
    assert.equal(await pending(), 1, 'one next run after every restart');

    workers.push(pod('a'), pod('b'));
    await sleep(EVERY_MS * 30);
    // A pod restarts while a run is in progress.
    await start([interval('kept')]);
    await sleep(EVERY_MS * 10);
    assert.equal(mostAtOnce, 1, 'a slow run never overlaps the next one');
    assert.ok(await queue.getCompletedCount(), 'slow runs still complete');
    assert.ok((await pending()) <= 1, 'late runs do not pile up');

    slowMs = 0;
    await sleep(EVERY_MS * (INTERVAL_COMPLETED_JOBS + 15));
    assert.ok(
      (await queue.getCompletedCount()) <= INTERVAL_COMPLETED_JOBS,
      'completed history stays short',
    );

    // Whichever pod was running the job goes away; the other carries on.
    const [busy] = ranOn;
    const other = busy === 'a' ? 'b' : 'a';
    await workers[busy === 'a' ? 0 : 1].close();
    ranOn.clear();
    await sleep(EVERY_MS * 10);
    assert.deepEqual([...ranOn], [other], 'the other pod takes over');

    await start([]);
    await sleep(EVERY_MS * 5);
    assert.deepEqual(await scheduled(), []);
    assert.equal(await pending(), 0, 'a removed schedule leaves no run behind');
    console.log('recurring jobs integration: ok');
  } finally {
    await Promise.all(workers.map((worker) => worker.close()));
    await Promise.all(queues.map((q) => q.obliterate({ force: true })));
    await Promise.all(queues.map((q) => q.close()));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
