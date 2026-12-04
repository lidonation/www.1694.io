import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BlockRef } from './adder-events';
import {
  MemoryAnalyticsStore,
  MemoryEventLog,
  type SimBlock,
  blockEvents,
  hash,
  prng,
  rollbackEvent,
} from './adder-shadow.fixtures';
import {
  PostgresAnalyticsStore,
  catchUpAnalytics,
  readChanges,
  reconcileAnalytics,
} from './analytics-projection';
import { runShadowBatch } from './shadow-consumer';
import {
  ShadowBusyError,
  commitStep,
  initShadow,
  formatIntersect,
  intersectPoints,
  readCheckpoint,
} from './shadow-store';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const START: BlockRef = { number: 100, slot: 2000, hash: hash('start') };

/** A Preview node that can extend and fork, and an Adder writer appending to one event log. */
class Simulation {
  chain: SimBlock[] = [{ ref: START, txs: [] }];
  log = new MemoryEventLog();
  private forks = 0;
  constructor(private readonly rand = prng(1)) {}
  get tip() {
    return this.chain[this.chain.length - 1].ref;
  }
  private pick<T>(items: T[]) {
    return items[Math.floor(this.rand() * items.length)];
  }
  extend(): SimBlock {
    const label = `${this.tip.number + 1}/${this.forks}`;
    const block: SimBlock = {
      ref: {
        number: this.tip.number + 1,
        slot: this.tip.slot + 1 + Math.floor(this.rand() * 40),
        hash: hash(`block${label}`),
      },
      txs: Array.from({ length: Math.floor(this.rand() * 4) }, (_, i) => ({
        hash: hash(`tx${label}/${i}`),
        votes:
          this.rand() < 0.6
            ? [
                {
                  voter: this.pick(['v0', 'v1', 'v2', 'v3']),
                  action: this.pick(['a0', 'a1', 'a2']),
                  vote: this.pick(['Yes', 'No', 'Abstain'] as const),
                },
              ]
            : undefined,
        delegations:
          this.rand() < 0.4
            ? [
                {
                  credential: this.pick(['c0', 'c1', 'c2', 'c3', 'c4']),
                  drep: this.pick(['d0', 'd1', 'd2']),
                },
              ]
            : undefined,
      })),
    };
    this.chain.push(block);
    return block;
  }
  write(block: SimBlock, lose: boolean | number = false) {
    const docs = blockEvents(block);
    // Only block and transaction rows: a lone governance row loss is undetectable (documented gap).
    const droppable = docs
      .map((d, i) => (d.includes('input.governance') ? -1 : i))
      .filter((i) => i >= 0);
    const dropped =
      typeof lose === 'number' ? lose : lose ? this.pick(droppable) : -1;
    docs.forEach((d, i) => i !== dropped && this.log.append(d));
  }
  fork(depth: number) {
    this.chain.splice(this.chain.length - depth, depth);
    this.forks++;
    this.log.append(rollbackEvent(this.tip));
  }
  /** Adder restarted with `--input-chainsync-intersect-point`: the node picks the first point on its chain. */
  restartAt(...points: BlockRef[]) {
    const point = points.find((p) =>
      this.chain.some((b) => b.ref.hash === p.hash),
    );
    expect(point).toBeDefined();
    this.log.append(rollbackEvent(point));
    const from = this.chain.findIndex((b) => b.ref.hash === point.hash);
    for (const block of this.chain.slice(from + 1)) this.write(block);
  }
  async recover(db: DataSource, schema: string) {
    this.restartAt(...(await intersectPoints(db, schema)));
  }
}

describe.skipIf(!url)('Adder shadow projection on PostgreSQL', () => {
  let db: DataSource;
  const schemas: string[] = [];
  const fresh = async () => {
    const schema = `adder_shadow_t${randomBytes(4).toString('hex')}`;
    schemas.push(schema);
    await initShadow(db, schema, 2, START);
    return schema;
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
  });
  afterEach(async () => {
    for (const s of schemas.splice(0))
      await db.query(`DROP SCHEMA IF EXISTS ${s} CASCADE`);
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  const rows = async (schema: string) =>
    (
      await db.query<{ r: string }[]>(
        `SELECT tx_hash||'|'||voter_hash||'|'||gov_action_tx_id||'|'||vote||'|'||block_hash AS r FROM ${schema}.votes
         UNION ALL SELECT tx_hash||'|'||stake_credential||'|'||drep_hash||'|'||block_hash FROM ${schema}.vote_delegations ORDER BY 1`,
      )
    ).map((r) => r.r);
  const expected = (chain: SimBlock[]) =>
    chain
      .flatMap(({ ref, txs }) =>
        txs.flatMap((tx) => [
          ...(tx.votes ?? []).map(
            (v) =>
              `${tx.hash}|${hash(v.voter).slice(0, 56)}|${hash(v.action)}|${v.vote}|${ref.hash}`,
          ),
          ...(tx.delegations ?? []).map(
            (d) =>
              `${tx.hash}|${hash(d.credential).slice(0, 56)}|${hash(d.drep).slice(0, 56)}|${ref.hash}`,
          ),
        ]),
      )
      .sort();
  const drain = async (sim: Simulation, schema: string, batchSize = 50) => {
    for (let i = 0; i < 200; i++) {
      const run = await runShadowBatch({
        source: sim.log,
        shadow: db,
        schema,
        batchSize,
      });
      if (run.status === 'halted') {
        await sim.recover(db, schema);
        // The node's next block (here a restart at the tip) closes the replayed tip block.
        sim.restartAt(sim.tip);
      } else if (run.status === 'caught-up') return;
    }
    throw new Error('shadow did not catch up');
  };

  it('ignores a duplicated block delivery and counts it once', async () => {
    const schema = await fresh();
    const sim = new Simulation();
    sim.restartAt(START);
    const b1 = sim.extend();
    sim.write(b1);
    sim.write(b1);
    sim.write(sim.extend());
    sim.restartAt(sim.tip);
    const run = await runShadowBatch({ source: sim.log, shadow: db, schema });
    expect(run).toMatchObject({
      applied: 2,
      duplicates: 1,
      status: 'caught-up',
    });
    expect(await rows(schema)).toEqual(expected(sim.chain));
  });

  it('reverts on rollback and reapplies the same block without stale or doubled rows', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(7));
    sim.restartAt(START);
    for (let i = 0; i < 4; i++) sim.write(sim.extend());
    const [b3, b4] = sim.chain.slice(3);
    sim.log.append(rollbackEvent(sim.chain[2].ref));
    sim.write(b3);
    sim.write(b4);
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    expect(await rows(schema)).toEqual(expected(sim.chain));
    const journal = await db.query<{ op: string }[]>(
      `SELECT op FROM ${schema}.journal WHERE block_hash=$1 ORDER BY seq`,
      [b3.ref.hash],
    );
    expect(journal.map((j) => j.op)).toEqual(['apply', 'revert', 'apply']);
  });

  it('leaves no partial block when the checkpoint update fails, then applies it once', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(3));
    sim.restartAt(START);
    const b1 = sim.extend();
    b1.txs = [
      {
        hash: hash('fail-tx'),
        votes: [{ voter: 'v0', action: 'a0', vote: 'No' }],
      },
    ];
    sim.write(b1);
    sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await db.query(`CREATE FUNCTION ${schema}.fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.block_hash = '${b1.ref.hash}' THEN RAISE EXCEPTION 'checkpoint write failed'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail BEFORE UPDATE ON ${schema}.checkpoint FOR EACH ROW EXECUTE FUNCTION ${schema}.fail();`);
    await expect(
      runShadowBatch({ source: sim.log, shadow: db, schema }),
    ).rejects.toThrow('checkpoint write failed');
    const cp = await readCheckpoint(db, schema);
    expect(cp.point).toEqual(START);
    expect(await rows(schema)).toEqual([]);
    expect(await db.query(`SELECT 1 FROM ${schema}.journal`)).toEqual([]);
    await db.query(`DROP TRIGGER fail ON ${schema}.checkpoint`);
    await drain(sim, schema);
    expect(await rows(schema)).toEqual(expected(sim.chain));
  });

  it('halts on a lost row and resumes only after Adder replays from the shadow checkpoint', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(11));
    sim.restartAt(START);
    sim.write(sim.extend());
    const lost = sim.extend();
    lost.txs = [{ hash: hash('lost') }];
    sim.write(lost, 1);
    for (let i = 0; i < 2; i++) sim.write(sim.extend());
    const halted = await runShadowBatch({
      source: sim.log,
      shadow: db,
      schema,
    });
    expect(halted.status).toBe('halted');
    const cp = await readCheckpoint(db, schema);
    expect(cp).toMatchObject({ awaitingResync: true, point: sim.chain[1].ref });
    const points = await intersectPoints(db, schema);
    expect(formatIntersect(points)).toBe(
      [1, 0]
        .map((i) => `${sim.chain[i].ref.slot}.${sim.chain[i].ref.hash}`)
        .join(','),
    );
    expect(
      await runShadowBatch({ source: sim.log, shadow: db, schema }),
    ).toMatchObject({ status: 'halted', applied: 0 });
    await sim.recover(db, schema);
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    expect(await readCheckpoint(db, schema)).toMatchObject({
      awaitingResync: false,
      point: sim.tip,
    });
    expect(await rows(schema)).toEqual(expected(sim.chain));
  });

  it('converges after a replay from an older checkpoint and records a rollback past the start as unrecoverable', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(5));
    sim.restartAt(START);
    for (let i = 0; i < 6; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    const settled: string[] = await rows(schema);
    sim.restartAt(sim.chain[2].ref);
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    expect(await rows(schema)).toEqual(settled);
    sim.log.append(
      rollbackEvent({ slot: START.slot - 1, hash: hash('before') }),
    );
    const run = await runShadowBatch({ source: sim.log, shadow: db, schema });
    expect(run.status).toBe('halted');
    expect(run.reason).toMatch(/outside the committed history/);
    expect(await rows(schema)).toEqual(settled);
  });

  it('refuses to re-initialise a shadow at another start or network', async () => {
    const schema = await fresh();
    await expect(initShadow(db, schema, 2, START)).resolves.toBeUndefined();
    await expect(
      initShadow(db, schema, 2, { ...START, hash: hash('other') }),
    ).rejects.toThrow(/already starts at/);
    await expect(initShadow(db, schema, 1, START)).rejects.toThrow(
      /belongs to network/,
    );
  });

  it('allows one writer per shadow', async () => {
    const schema = await fresh();
    const holder = db.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `adder-shadow:${schema}`,
    ]);
    try {
      await expect(
        commitStep(db, schema, {
          kind: 'backward',
          point: START,
          position: '1',
        }),
      ).rejects.toBeInstanceOf(ShadowBusyError);
    } finally {
      await holder.rollbackTransaction();
      await holder.release();
    }
  });

  it('propagates rollback corrections to an analytical store that crashed after the shadow committed', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(21));
    const store = new MemoryAnalyticsStore();
    sim.restartAt(START);
    for (let i = 0; i < 5; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    expect(await catchUpAnalytics(db, schema, store)).toMatchObject({
      rebuilt: true,
    });
    sim.fork(2);
    for (let i = 0; i < 3; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    store.failBeforeCheckpoint = true;
    await expect(catchUpAnalytics(db, schema, store)).rejects.toThrow(
      'before checkpoint',
    );
    expect((await reconcileAnalytics(db, schema, store)).status).toBe(
      'lagging',
    );
    await catchUpAnalytics(db, schema, store);
    expect((await reconcileAnalytics(db, schema, store)).status).toBe('match');
  });

  it('rebuilds an analytical store that is ahead of a re-initialised shadow journal', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(31));
    const store = new MemoryAnalyticsStore();
    sim.restartAt(START);
    for (let i = 0; i < 3; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    store.seq = '999999';
    expect(await catchUpAnalytics(db, schema, store)).toMatchObject({
      rebuilt: true,
    });
    expect((await reconcileAnalytics(db, schema, store)).status).toBe('match');
  });

  it('refuses an analytical batch read before another writer moved the checkpoint', async () => {
    const schema = await fresh();
    const analytics = `adder_analytics_t${randomBytes(4).toString('hex')}`;
    schemas.push(analytics);
    const store = new PostgresAnalyticsStore(db, analytics);
    await store.init();
    const sim = new Simulation(prng(41));
    sim.restartAt(START);
    for (let i = 0; i < 3; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    await catchUpAnalytics(db, schema, store);
    sim.fork(1);
    for (let i = 0; i < 3; i++) sim.write(sim.extend());
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    const batch = await readChanges(db, schema, await store.checkpoint());
    expect(batch.length).toBeGreaterThan(0);
    const last = batch[batch.length - 1].seq;
    await store.apply(batch, last);
    await expect(store.apply(batch, last)).rejects.toThrow(ShadowBusyError);
    expect((await reconcileAnalytics(db, schema, store)).status).toBe('match');
  });

  it('replays journal reverts in numeric order once sequence numbers pass 9', async () => {
    const schema = await fresh();
    const sim = new Simulation(prng(2));
    const store = new MemoryAnalyticsStore();
    const voted = (label: string) => {
      const block = sim.extend();
      block.txs = [
        {
          hash: hash(`${label}${block.ref.number}`),
          votes: [
            { voter: `${label}${block.ref.number}`, action: 'a0', vote: 'Yes' },
          ],
        },
      ];
      sim.write(block);
    };
    sim.restartAt(START);
    for (let i = 0; i < 8; i++) voted('old');
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    await catchUpAnalytics(db, schema, store);
    sim.fork(4);
    for (let i = 0; i < 4; i++) voted('new');
    sim.restartAt(sim.tip);
    await drain(sim, schema);
    await catchUpAnalytics(db, schema, store, 3);
    expect((await reconcileAnalytics(db, schema, store)).status).toBe('match');
  });

  it.each(Array.from({ length: 12 }, (_, i) => i + 1))(
    'converges under duplicates, forks, lost rows, restarts and analytical outages (seed %i)',
    async (seed) => {
      const schema = await fresh();
      const analytics = `${schema}_olap`;
      schemas.push(analytics);
      const rand = prng(seed);
      const sim = new Simulation(rand);
      const memory = new MemoryAnalyticsStore();
      const postgres = new PostgresAnalyticsStore(db, analytics);
      await postgres.init();
      sim.restartAt(START);
      for (let op = 0; op < 40; op++) {
        const r = rand();
        if (r < 0.4) sim.write(sim.extend(), rand() < 0.1);
        else if (r < 0.5 && sim.chain.length > 2) {
          sim.fork(1 + Math.floor(rand() * Math.min(3, sim.chain.length - 1)));
          sim.write(sim.extend());
        } else if (r < 0.6 && sim.chain.length > 1)
          sim.write(sim.chain[1 + Math.floor(rand() * (sim.chain.length - 1))]);
        else if (r < 0.7)
          sim.restartAt(sim.chain[Math.floor(rand() * sim.chain.length)].ref);
        else if (r < 0.9) {
          const run = await runShadowBatch({
            source: sim.log,
            shadow: db,
            schema,
            batchSize: 1 + Math.floor(rand() * 8),
          });
          if (run.status === 'halted') await sim.recover(db, schema);
        } else {
          memory.failBeforeCheckpoint = rand() < 0.5;
          await catchUpAnalytics(db, schema, memory).catch(() => undefined);
          await catchUpAnalytics(db, schema, postgres);
        }
      }
      memory.failBeforeCheckpoint = false;
      sim.restartAt(sim.tip);
      await drain(sim, schema);
      expect((await readCheckpoint(db, schema)).point).toEqual(sim.tip);
      expect(await rows(schema)).toEqual(expected(sim.chain));
      const blocks = await db.query<{ block_hash: string }[]>(
        `SELECT block_hash FROM ${schema}.blocks ORDER BY slot`,
      );
      expect(blocks.map((b) => b.block_hash)).toEqual(
        sim.chain.map((b) => b.ref.hash),
      );
      for (const store of [memory, postgres]) {
        await catchUpAnalytics(db, schema, store);
        expect((await reconcileAnalytics(db, schema, store)).status).toBe(
          'match',
        );
      }
      const rebuilt = new PostgresAnalyticsStore(db, `${analytics}_r`);
      schemas.push(`${analytics}_r`);
      await rebuilt.init();
      expect((await catchUpAnalytics(db, schema, rebuilt)).rebuilt).toBe(true);
      expect(await rebuilt.tallies()).toEqual(await postgres.tallies());
    },
  );
});
