/** Dedicated local database ONLY: QUOTA_TEST_DB_URL=postgres://postgres@127.0.0.1:55439/postgres pnpm exec ts-node test/quota.integration.ts */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import {
  RequestBudget,
  ProviderDeferred,
} from '../src/blockfrost/request-budget';
import {
  runBatch,
  staged,
  syncItem,
  stakeEpoch,
  multiDaySnapshot,
  batchDatabase,
  batchAdmission,
} from '../src/blockfrost/sync-run';
import { CardanoRequestBudget1793611800000 } from '../../backend/src/migrations/1793611800000-CardanoRequestBudget';

async function main() {
  const url = process.env.QUOTA_TEST_DB_URL;
  assert(
    url &&
      (new URL(url).hostname === '127.0.0.1' ||
        (process.env.CI === 'true' && new URL(url).hostname === 'postgres')),
    'Requires a dedicated local or CI test database',
  );
  const schema = `quota_test_${Date.now()}`;
  const admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema} -c timezone=Pacific/Auckland` },
  }).initialize();
  try {
    const runner = db.createQueryRunner();
    await runner.connect();
    await new CardanoRequestBudget1793611800000().up(runner);
    await runner.release();
    // The application no longer counts gateway requests: a positive limit is
    // only an on switch and nothing is written to the legacy ledger.
    const snapshot = () =>
      db.query('SELECT * FROM cardano_request_budget ORDER BY scope');
    const before = await snapshot();
    const budget = new RequestBudget(
      new ConfigService({
        CARDANO_DAILY_LIMIT: '1',
        CARDANO_BATCH_DAILY_LIMIT: '1',
      }),
    );
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => budget.acquire('race', i % 2 > 0)),
    );
    assert(
      (await budget.failure('race', { response: { status: 402 } })) instanceof
        ProviderDeferred,
    );
    await budget.acquire('race', true);
    assert.deepEqual(await snapshot(), before);
    await assert.rejects(
      new RequestBudget(new ConfigService({})).acquire('unconfigured', false),
      ProviderDeferred,
    );
    assert.throws(
      () => new RequestBudget(new ConfigService({ CARDANO_DAILY_LIMIT: '-1' })),
    );
    const scoped = new RequestBudget(
      new ConfigService({ CARDANO_QUOTA_PRIMARY_SCOPE: 'one' }),
    );
    assert.equal(scoped.scope(), 'one');

    await db.query(
      'CREATE TABLE fixture(id text PRIMARY KEY, value integer NOT NULL)',
    );
    // One gateway request is admitted per simulated day; the rest defer.
    let allowance = 1;
    let requests = 0,
      writes = 0;
    const job: any = {
      id: 'run',
      queueName: 'integration',
      data: {},
      updateProgress: async () => undefined,
      updateData: async function (data: any) {
        this.data = data;
      },
    };
    const fetch = (key: string) =>
      staged(`request:${key}`, async () => {
        if (allowance <= 0)
          throw new ProviderDeferred('multi-day', 'quota', Date.now() + 1000);
        allowance--;
        requests++;
        return key;
      });
    const work = async () => {
      const a = await syncItem('a', async () => {
        await fetch('a');
        await batchDatabase(db).query(
          "INSERT INTO fixture VALUES('a',1) ON CONFLICT(id) DO UPDATE SET value=1",
        );
        writes++;
        return 1;
      });
      const b = await syncItem('b', async () => {
        await fetch('b-one');
        await fetch('b-two');
        await batchDatabase(db).query(
          "INSERT INTO fixture VALUES('b',1) ON CONFLICT(id) DO UPDATE SET value=1",
        );
        writes++;
        return 1;
      });
      return { success: true, count: a + b };
    };
    for (let day = 1; day <= 2; day++) {
      await assert.rejects(
        runBatch(db, job, undefined, work),
        ProviderDeferred,
      );
      assert.equal(requests, day);
      allowance = 1;
      await db.query('UPDATE cardano_sync_run SET next_run_at=NULL');
    }
    const result = await runBatch(db, job, undefined, work);
    assert.equal(result.count, 2);
    assert.equal(requests, 3);
    assert.equal(writes, 2);
    assert.equal((await db.query('SELECT * FROM fixture')).length, 2);
    await runBatch(db, job, undefined, async () => {
      throw new Error('finished continuation must not replay');
    });

    // A different trigger adopts the existing durable run instead of starting from page one.
    const first: any = { ...job, id: 'first', queueName: 'adopt', data: {} };
    await assert.rejects(
      runBatch(db, first, undefined, async () => {
        await staged('partial', async () => 'saved');
        throw new ProviderDeferred('x', 'quota', Date.now() + 1000);
      }),
      ProviderDeferred,
    );
    await db.query('UPDATE cardano_sync_run SET next_run_at=NULL');
    const next: any = { ...first, id: 'next', data: {} };
    await runBatch(db, next, undefined, async () => {
      assert.equal(
        await staged('partial', async () => {
          throw new Error('lost staging');
        }),
        'saved',
      );
      return { success: true };
    });
    assert.equal(first.data.cardanoRunId, next.data.cardanoRunId);

    const epochJob: any = { ...job, queueName: 'epochs', data: {} };
    await runBatch(db, epochJob, undefined, async () => {
      await stakeEpoch(600);
      await staged('old-power', async () => 'old');
      await stakeEpoch(601);
      assert.equal(await staged('old-power', async () => 'new'), 'new');
      return { success: true };
    });
    const oldJob: any = { ...job, queueName: 'old-snapshot', data: {} };
    await assert.rejects(
      runBatch(db, oldJob, undefined, async () => {
        throw new ProviderDeferred('x', 'quota', Date.now() + 1000);
      }),
      ProviderDeferred,
    );
    await db.query(
      "UPDATE cardano_sync_run SET started_at=now()-interval '2 days',next_run_at=NULL WHERE scope='old-snapshot:all'",
    );
    await runBatch(db, oldJob, undefined, async () => {
      assert.equal(multiDaySnapshot(), true);
      return { success: true };
    });

    // Failed transactions roll back BOTH application writes and checkpoints. A Redis run ID
    // written before a database rollback must not cause the continuation to be skipped.
    const crash: any = { ...job, queueName: 'rollback', data: {} };
    await assert.rejects(
      runBatch(db, crash, undefined, async () => {
        await syncItem('atomic', async () => {
          await batchDatabase(db).query(
            "INSERT INTO fixture VALUES('crash',1)",
          );
          return 1;
        });
        throw new Error('simulated process failure');
      }),
      /simulated process failure/,
    );
    assert.equal(
      (await db.query("SELECT * FROM fixture WHERE id='crash'")).length,
      0,
    );
    await runBatch(db, crash, undefined, async () => {
      await syncItem('atomic', async () => {
        await batchDatabase(db).query("INSERT INTO fixture VALUES('crash',1)");
        return 1;
      });
      return { success: true };
    });
    assert.equal(
      (await db.query("SELECT * FROM fixture WHERE id='crash'")).length,
      1,
    );
    const chunk: any = { ...job, queueName: 'bounded-chunks', data: {} };
    let dispatched = 0;
    const chunkWork = async () => {
      for (let i = 0; i < 51; i++)
        await staged(`chunk-${i}`, async () => {
          batchAdmission();
          dispatched++;
          return i;
        });
      return { success: true };
    };
    await assert.rejects(
      runBatch(db, chunk, undefined, chunkWork),
      ProviderDeferred,
    );
    assert.equal(dispatched, 50);
    await db.query(
      "UPDATE cardano_sync_run SET next_run_at=NULL WHERE scope='bounded-chunks:all'",
    );
    await runBatch(db, chunk, undefined, chunkWork);
    assert.equal(
      dispatched,
      51,
      'completed requests are not dispatched again after a chunk boundary',
    );

    // Global writer lock rejects overlapping scopes before any provider work.
    const lock = db.createQueryRunner();
    await lock.connect();
    await lock.startTransaction();
    await lock.query('SELECT pg_advisory_xact_lock(169480002)');
    const busy: any = { ...job, queueName: 'busy', data: {} };
    await assert.rejects(
      runBatch(db, busy, undefined, async () => {
        throw new Error('concurrent work');
      }),
      ProviderDeferred,
    );
    await lock.rollbackTransaction();
    await lock.release();
    console.log(
      'PASS: uncounted admissions, fail-closed config, multi-day mid-item resume, coalescing, epoch rollover, multi-day snapshot guard, writer exclusion',
    );
  } finally {
    await db.destroy();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
