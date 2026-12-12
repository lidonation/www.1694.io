import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { LocalBudgetPollRegistry } from './budget-poll-registry';
import { BudgetUpstreamRefusal } from './budget-upstream';
import { BudgetPollRegistry1796166000000 } from '../migrations/1796166000000-BudgetPollRegistry';
import { BudgetResponseWeights1796156001000 } from '../migrations/1796156001000-BudgetResponseWeights';
import type {
  BudgetRegistryAuthority,
  RegistryPoll,
} from './budget-registry.contract';

describe.skipIf(!process.env.BUDGET_TEST_DATABASE_URL)(
  'local SQL registry storage (fenced-source fixture, not upstream acceptance)',
  () => {
    let db: DataSource, admin: DataSource, registry: LocalBudgetPollRegistry;
    const schema = 'registry_' + randomUUID().replaceAll('-', '');
    let revision = 'r1';
    const authority: BudgetRegistryAuthority = {
      withCurrent: async (_id, cb) => cb(revision),
    };
    const poll: RegistryPoll = {
      proposalId: '1',
      pollId: '2',
      open: true,
      responses: [{ id: '10', drepKey: 'id:A', vote: true }],
    };
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.BUDGET_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.BUDGET_TEST_DATABASE_URL,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const q = db.createQueryRunner();
      await q.connect();
      try {
        await new BudgetResponseWeights1796156001000().up(q);
        await new BudgetPollRegistry1796166000000().up(q);
      } finally {
        await q.release();
      }
      registry = new LocalBudgetPollRegistry(db, authority);
    });
    beforeEach(async () => {
      revision = 'r1';
      await db.query(
        'TRUNCATE budget_poll_registry_response,budget_poll_registry,budget_response_weight,budget_poll_registry_intent',
      );
      await registry.replace(poll, 'r1');
    });
    afterAll(async () => {
      await db?.destroy();
      await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin?.destroy();
    });
    it('missing local fence refuses without reading even the registry', async () => {
      const query = vi.fn();
      const unavailable = new LocalBudgetPollRegistry({
        query,
      } as unknown as DataSource);
      await expect(unavailable.withCurrent('1', vi.fn())).rejects.toMatchObject(
        { status: 503 },
      );
      expect(query).not.toHaveBeenCalled();
    });
    it('reads the exact current complete set and rejects stale revisions/uncertain state', async () => {
      expect(await registry.withCurrent('1', async (p) => p)).toEqual(poll);
      revision = 'r2';
      const cb = vi.fn();
      await expect(registry.withCurrent('1', cb)).rejects.toMatchObject({
        status: 503,
      });
      expect(cb).not.toHaveBeenCalled();
      revision = 'r1';
      await registry.invalidate('1');
      await expect(registry.withCurrent('1', cb)).rejects.toMatchObject({
        status: 503,
      });
      await registry.replace(poll, 'r1');
      expect(await registry.withCurrent('1', async (p) => p)).toEqual(poll);
    });
    it('complete external replacement deletes response copies and receipts, keeping no withdrawal history', async () => {
      await db.query(
        "INSERT INTO budget_response_weight(response_id,poll_id,drep_id,power_ada) VALUES('10','2','A','10')",
      );
      await registry.replace({ ...poll, responses: [] }, 'r2');
      revision = 'r2';
      expect(
        (await registry.withCurrent('1', async (p) => p)).responses,
      ).toEqual([]);
      expect(
        await db.query('SELECT * FROM budget_poll_registry_response'),
      ).toEqual([]);
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
    });
    it('even same-choice external replacements invalidate old weights without a verified response revision', async () => {
      await db.query(
        "INSERT INTO budget_response_weight(response_id,poll_id,drep_id,power_ada) VALUES('10','2','A','10')",
      );
      await registry.replace(poll, 'r2');
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
      await registry.replace(
        { ...poll, responses: [{ ...poll.responses[0], vote: false }] },
        'r3',
      );
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
    });
    it('serializes consumers and a concurrent close across two instances', async () => {
      const other = new LocalBudgetPollRegistry(db, authority);
      const seen: boolean[] = [];
      let entered!: () => void, release!: () => void;
      const enteredPromise = new Promise<void>((r) => (entered = r));
      const released = new Promise<void>((r) => (release = r));
      const first = registry.withCurrent('1', async (p) => {
        seen.push(p.open);
        entered();
        await released;
      });
      await enteredPromise;
      const close = other.replace({ ...poll, open: false }, 'r1');
      release();
      await Promise.all([first, close]);
      await other.withCurrent('1', async (p) => {
        seen.push(p.open);
      });
      expect(seen).toEqual([true, false]);
    });
    it('persists uncertainty before sending, surviving rollback and a simulated process crash; refuses replay until reconciliation', async () => {
      await expect(
        registry.withCurrent('1', async (_p, _m, begin) => {
          await begin();
          const fromOtherConnection = await db.query(
            'SELECT * FROM budget_poll_registry_intent',
          );
          expect(fromOtherConnection).toEqual([{ proposal_id: '1' }]);
          throw new Error(
            'simulated upstream success then persistence failure',
          );
        }),
      ).rejects.toThrow('simulated upstream success');
      const other = new LocalBudgetPollRegistry(db, authority);
      const replay = vi.fn();
      await expect(other.withCurrent('1', replay)).rejects.toMatchObject({
        status: 503,
      });
      expect(replay).not.toHaveBeenCalled();
      await registry.replace(poll, 'r2');
      revision = 'r2';
      expect(await other.withCurrent('1', async (p) => p)).toEqual(poll);
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([]);
    });
    it('a definitive upstream refusal after begin clears the intent, an ambiguous failure keeps it', async () => {
      await expect(
        registry.withCurrent('1', async (_p, _m, begin) => {
          await begin();
          throw new BudgetUpstreamRefusal('refused upstream', 400);
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([]);
      expect(await registry.withCurrent('1', async (p) => p)).toEqual(poll);
      await expect(
        registry.withCurrent('1', async (_p, _m, begin) => {
          await begin();
          throw new Error('timeout');
        }),
      ).rejects.toThrow('timeout');
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([{ proposal_id: '1' }]);
    });
    it('a refusal before begin leaves no intent even when it is an upstream refusal type', async () => {
      await expect(
        registry.withCurrent('1', async () => {
          throw new BudgetUpstreamRefusal('refused', 403);
        }),
      ).rejects.toMatchObject({ status: 403 });
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([]);
    });
    it('a replacement that changes the poll also drops the previous poll receipts', async () => {
      await db.query(
        "INSERT INTO budget_response_weight(response_id,poll_id,drep_id,power_ada) VALUES('10','2','A','10')",
      );
      await registry.replace({ ...poll, pollId: '3', responses: [] }, 'r2');
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
    });
    it('local refusals have no registry mutations, while successful operations clear intent only after committing', async () => {
      await expect(
        registry.withCurrent('1', async () => {
          throw new Error('refused');
        }),
      ).rejects.toThrow('refused');
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([]);
      await registry.withCurrent('1', async (_p, m, begin) => {
        await begin();
        await m.query(
          'UPDATE budget_poll_registry SET is_open=false WHERE proposal_id=$1',
          ['1'],
        );
      });
      expect(
        await db.query('SELECT * FROM budget_poll_registry_intent'),
      ).toEqual([]);
      expect((await registry.withCurrent('1', async (p) => p)).open).toBe(
        false,
      );
    });
    it('migration rolls down and up without a response-history table', async () => {
      const q = db.createQueryRunner();
      await q.connect();
      try {
        const m = new BudgetPollRegistry1796166000000();
        await m.down(q);
        await m.up(q);
      } finally {
        await q.release();
      }
    });
  },
);
