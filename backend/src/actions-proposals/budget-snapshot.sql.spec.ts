import 'reflect-metadata';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import catalogue from '../funding-groups/data/catalogue-v2.json';
import { seedFundingCatalogue } from '../funding-groups/funding-groups.seed';
import type { DrepPollPowers } from '../funding-groups/drep-poll-powers';
import { recordBudgetCycleClose } from './budget-snapshot.store';
import {
  BudgetSnapshotStore,
  stageBudgetCycleClose,
} from './budget-snapshot.store';

const gatewayPowers: DrepPollPowers = {
  epoch: 600,
  source: 'gateway drep-distribution',
  powers: [
    { drepId: 'drepA', powerAda: '100.000000' },
    { drepId: 'drepB', powerAda: '50.000000' },
    { drepId: 'drepC', powerAda: '999.000000' },
    { drepId: 'unanswered', powerAda: '1.000000' },
  ],
};
import type {
  BudgetClosePoll,
  BudgetFinalTally,
} from './budget-snapshot.contract';

// Deliberate close-source fixture; this is not evidence that deployed GovTool is coordinated.
const polls: BudgetClosePoll[] = [
  {
    proposalId: '1',
    pollId: '2',
    responses: [
      {
        id: '10',
        drepId: 'drepA',
        vote: true,
        withdrawn: false,
        createdAt: null,
      },
      {
        id: '11',
        drepId: 'drepB',
        vote: false,
        withdrawn: false,
        createdAt: null,
      },
      {
        id: '12',
        drepId: 'drepC',
        vote: false,
        withdrawn: true,
        createdAt: null,
      },
    ],
  },
];
describe.skipIf(!process.env.BUDGET_TEST_DATABASE_URL)(
  'close capture on PostgreSQL',
  () => {
    let db: DataSource, admin: DataSource;
    const schema = `close_${randomUUID().replaceAll('-', '')}`;
    const key = ['intersect', '2025-cardano-budget'];
    const second = 'second-close';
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
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new FundingGroups1796175000000().up(r);
        await new BudgetCycleSnapshots1796217000000().up(r);
        await new BudgetCloseFromGateway1796425500000().up(r);
        await new BudgetUpstreamStorage1797001009000().up(r);
        await new BudgetUpstreamFreeze1797001012000().up(r);
      } finally {
        await r.release();
      }
    });
    afterAll(async () => {
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    beforeEach(async () => {
      // Fixture reset only: production rows are append-only and cannot be changed/deleted.
      await db.query(
        'TRUNCATE budget_poll_result,budget_cycle_snapshot,budget_cycle_capture,budget_cycle_close',
      );
      await db.query(
        'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug=$2',
        [key[0], second],
      );
      await db.query(
        "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"open\"') WHERE group_slug=$1 AND slug=$2",
        key,
      );
    });
    type CloseRecord = {
      id: string;
      epoch: number | null;
      captured_at: Date;
      powers: unknown[];
      threshold: unknown;
    };
    const close = () =>
      db.transaction(async (manager) => {
        await manager.query(
          "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
          key,
        );
        await recordBudgetCycleClose(manager, key[0], key[1], gatewayPowers);
        await stageBudgetCycleClose(manager, key[0], key[1], [
          ...polls,
          { proposalId: '3', pollId: '4', responses: [] },
        ]);
        return manager.query<CloseRecord[]>('SELECT * FROM budget_cycle_close');
      });
    const closeSecond = (secondPolls: BudgetClosePoll[]) =>
      db.transaction(async (manager) => {
        await manager.query(
          `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
          SELECT group_slug,$2,999,start_date,end_date,jsonb_set(record,'{state}','"open"')
          FROM funding_cycles WHERE group_slug=$1 AND slug=$3`,
          [key[0], second, key[1]],
        );
        await manager.query(
          "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
          [key[0], second],
        );
        await recordBudgetCycleClose(manager, key[0], second, gatewayPowers);
        await stageBudgetCycleClose(manager, key[0], second, secondPolls);
      });
    it('captures every DRep once at the state transition, stages only returned responses and threshold', async () => {
      const [row] = await close();
      expect(row.powers).toHaveLength(4);
      expect(row.epoch).toBe(600);
      expect(row.captured_at).toBeInstanceOf(Date);
      expect(row.threshold).toMatchObject({ percent: 50, comparison: 'gt' });
      const [{ results }] = await db.query<{ results: BudgetFinalTally[] }[]>(
        'SELECT results FROM budget_cycle_capture',
      );
      expect(results[0]).toMatchObject({
        state: 'final',
        snapshot: row.id,
        totalPowerAda: '150.000000',
        yes: { count: 1, powerAda: '100.000000' },
        no: { count: 1, powerAda: '50.000000' },
      });
      expect(results).toHaveLength(2);
      expect(results[1].pollId).toBe('4');
      expect(results[0].responders).toHaveLength(3);
      expect(results[0].responders[2]).toMatchObject({
        withdrawn: true,
        powerAda: null,
        sharePercent: null,
      });
      expect(JSON.stringify(results)).not.toContain('deleted-response');
      expect(
        (
          await db.query<{ results: BudgetFinalTally[] }[]>(
            'SELECT results FROM budget_cycle_capture',
          )
        )[0].results,
      ).toEqual(results);
      expect(await new BudgetSnapshotStore(db).readProposal('1')).toBeNull();
    });
    it('publishes atomically once across concurrent workers, then serves immutable poll and cycle references', async () => {
      await close();
      const results = await Promise.all([
        db.query<{ n: number }[]>(
          'SELECT finalize_budget_cycle_snapshots(50) AS n',
        ),
        db.query<{ n: number }[]>(
          'SELECT finalize_budget_cycle_snapshots(50) AS n',
        ),
      ]);
      expect(results.reduce((sum, r) => sum + r[0].n, 0)).toBe(1);
      expect(
        await db.query<{ n: number }[]>(
          'SELECT finalize_budget_cycle_snapshots(50) AS n',
        ),
      ).toEqual([{ n: 0 }]);
      const store = new BudgetSnapshotStore(db);
      const before = await store.read('1', '2');
      expect(before?.state).toBe('final');
      expect(before?.snapshotReference.epoch).toBe(600);
      expect(await store.readProposal('1')).toEqual(before);
      expect(await store.read('other', '2')).toBeNull();
      expect(await store.read('1', 'other')).toBeNull();
      const detail = await new FundingGroupsService(db, store).findCycle(
        key[0],
        key[1],
      );
      expect(detail.cycle.snapshot).toEqual(before?.snapshotReference);
      await expect(
        db.query("UPDATE budget_poll_result SET result='{}'"),
      ).rejects.toThrow('immutable');
      await expect(
        db.query('DELETE FROM budget_cycle_snapshot'),
      ).rejects.toThrow('immutable');
    });
    it('rolls a failing cycle back whole and keeps publishing later cycles', async () => {
      const [first] = await close();
      await closeSecond([{ proposalId: '5', pollId: '6', responses: [] }]);
      await db.query(
        "ALTER TABLE budget_poll_result ADD CONSTRAINT publication_failure CHECK(poll_id<>'4')",
      );
      try {
        expect(
          await db.query<{ n: number }[]>(
            'SELECT finalize_budget_cycle_snapshots(50) AS n',
          ),
        ).toEqual([{ n: 1 }]);
        expect(
          await db.query(
            'SELECT poll_id FROM budget_poll_result ORDER BY poll_id',
          ),
        ).toEqual([{ poll_id: '6' }]);
        expect(
          await db.query('SELECT 1 FROM budget_cycle_snapshot WHERE id=$1', [
            first.id,
          ]),
        ).toEqual([]);
      } finally {
        await db.query(
          'ALTER TABLE budget_poll_result DROP CONSTRAINT publication_failure',
        );
      }
      expect(
        await db.query<{ n: number }[]>(
          'SELECT finalize_budget_cycle_snapshots(50) AS n',
        ),
      ).toEqual([{ n: 1 }]);
      expect(await new BudgetSnapshotStore(db).read('1', '2')).toMatchObject({
        snapshot: first.id,
      });
    });
    it('refuses to capture a poll that already belongs to another close', async () => {
      await close();
      await expect(closeSecond(polls)).rejects.toThrow('another close capture');
      expect(
        await db.query('SELECT 1 FROM budget_cycle_close WHERE cycle_slug=$1', [
          second,
        ]),
      ).toEqual([]);
    });
    it('ignores a non-poll mechanism and bounds finalization batch input', async () => {
      await db.query(
        "UPDATE funding_groups SET record=jsonb_set(record,'{mechanism,kind}','\"committee\"') WHERE slug=$1",
        [key[0]],
      );
      try {
        await db.transaction(async (m) => {
          await m.query(
            "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
            key,
          );
          expect(
            await recordBudgetCycleClose(m, key[0], key[1], gatewayPowers),
          ).toBe(false);
        });
        expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
      } finally {
        await db.query(
          "UPDATE funding_groups SET record=jsonb_set(record,'{mechanism,kind}','\"drep-poll\"') WHERE slug=$1",
          [key[0]],
        );
      }
      for (const n of [null, 0, 51])
        await expect(
          db.query('SELECT finalize_budget_cycle_snapshots($1)', [n]),
        ).rejects.toThrow('batch size');
    });
    it('cannot publish a power-only close without the authoritative close response set', async () => {
      await db.transaction(async (m) => {
        await m.query(
          "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
          key,
        );
        await recordBudgetCycleClose(m, key[0], key[1], gatewayPowers);
      });
      expect(
        await db.query<{ n: number }[]>(
          'SELECT finalize_budget_cycle_snapshots(50) AS n',
        ),
      ).toEqual([{ n: 0 }]);
      expect(
        await new BudgetSnapshotStore(db).readCycle(key[0], key[1]),
      ).toBeNull();
    });
    it('does not reconstruct a capture for an earlier close or permit a later response read', async () => {
      await db.query(
        "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
        key,
      );
      await expect(
        db.transaction((m) => stageBudgetCycleClose(m, key[0], key[1], polls)),
      ).rejects.toThrow('close-time');
      expect(await db.query('SELECT * FROM budget_cycle_capture')).toEqual([]);
      expect(await new BudgetSnapshotStore(db).readProposal('1')).toBeNull();
    });
    it('never recaptures on reimport, and rejected/rolled-back captures leave no partial final data', async () => {
      await expect(
        db.transaction(async (m) => {
          await m.query(
            "UPDATE funding_cycles SET record=jsonb_set(record,'{state}','\"closed\"') WHERE group_slug=$1 AND slug=$2",
            key,
          );
          await recordBudgetCycleClose(m, key[0], key[1], gatewayPowers);
          await stageBudgetCycleClose(m, key[0], key[1], [...polls, ...polls]);
        }),
      ).rejects.toThrow('Duplicate');
      expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
      const before = await close();
      expect(
        await db.transaction((m) =>
          recordBudgetCycleClose(m, key[0], key[1], gatewayPowers),
        ),
      ).toBe(false);
      expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual(
        before,
      );
      await expect(
        db.query('UPDATE budget_cycle_close SET epoch=601'),
      ).rejects.toThrow('immutable');
      await expect(
        db.query('DELETE FROM budget_cycle_capture'),
      ).rejects.toThrow('immutable');
    });
    it('closing a DRep poll by catalogue import freezes the gateway powers in the same transaction', async () => {
      const read = vi.fn(() => Promise.resolve(gatewayPowers));
      await seedFundingCatalogue(db, catalogue, read);
      expect(read).toHaveBeenCalledTimes(1);
      const [row] = await db.query<CloseRecord[]>(
        'SELECT * FROM budget_cycle_close WHERE group_slug=$1 AND cycle_slug=$2',
        key,
      );
      expect(row).toMatchObject({
        epoch: 600,
        source: 'gateway drep-distribution',
        powers: gatewayPowers.powers,
      });
      await seedFundingCatalogue(db, catalogue, read);
      expect(read).toHaveBeenCalledTimes(1);
    });
    it('refuses the close and leaves the cycle open when the gateway cannot answer', async () => {
      await expect(
        seedFundingCatalogue(db, catalogue, () =>
          Promise.reject(new Error('gateway unavailable')),
        ),
      ).rejects.toThrow('gateway unavailable');
      await expect(seedFundingCatalogue(db, catalogue)).rejects.toThrow(
        'Cardano gateway',
      );
      const [{ state }] = await db.query<{ state: string }[]>(
        "SELECT record->>'state' AS state FROM funding_cycles WHERE group_slug=$1 AND slug=$2",
        key,
      );
      expect(state).toBe('open');
      expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
    });
    it('rolls migration down and up, without manufacturing historical snapshots', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new BudgetCloseFromGateway1796425500000().down(r);
        await new BudgetCycleSnapshots1796217000000().down(r);
        await new BudgetCycleSnapshots1796217000000().up(r);
        await new BudgetCloseFromGateway1796425500000().up(r);
      } finally {
        await r.release();
      }
      expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
    });
  },
);
