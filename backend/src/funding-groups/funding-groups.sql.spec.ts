import { FundingDirectoryController } from './funding-directory.controller';
import { FundingDirectoryService } from './funding-directory.service';
import { CycleSummaryService } from './cycle-summary.service';
import { cycleFigures } from './chain-vendor-contracts';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import type { FundingDirectoryResponse } from './funding-directory.contract';
import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { seedFundingCatalogue } from './funding-groups.seed';
import { FundingGroupsService } from './funding-groups.service';
import { FundingGroupsController } from './funding-groups.controller';
import catalogue from './data/catalogue-v2.json';
import original from './data/catalogue.json';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import deferred from './data/deferred-cycles.json';

// Only a disposable database: each run creates and drops its own schema.
describe.skipIf(!process.env.FUNDING_TEST_DATABASE_URL)(
  'funding registry PostgreSQL and HTTP',
  () => {
    let db: DataSource,
      admin: DataSource,
      app: INestApplication,
      service: FundingGroupsService;
    const schema = `funding_${randomUUID().replaceAll('-', '')}`;
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.FUNDING_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.FUNDING_TEST_DATABASE_URL,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await new FundingGroups1796175000000().up(runner);
        await new FundingDirectoryIdentity1796389800000().up(runner);
        await new BudgetUpstreamStorage1797001009000().up(runner);
        await runner.commitTransaction();
      } catch (e) {
        await runner.rollbackTransaction();
        throw e;
      } finally {
        await runner.release();
      }
      service = new FundingGroupsService(db);
      const module = await Test.createTestingModule({
        controllers: [FundingGroupsController, FundingDirectoryController],
        providers: [
          { provide: FundingGroupsService, useValue: service },
          {
            provide: FundingDirectoryService,
            useValue: new FundingDirectoryService(
              service,
              new CycleSummaryService(
                service,
                {
                  read: () =>
                    Promise.resolve(
                      cycleFigures(emptyTreasuryRecord(), [], [], null),
                    ),
                },
                () => Promise.resolve(undefined),
              ),
            ),
          },
        ],
      }).compile();
      app = module.createNestApplication();
      await app.init();
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('migration seeds five groups and only the two source-dated cycles', async () => {
      expect((await service.findAll()).map((g) => g.slug)).toEqual(
        catalogue.groups.map((g) => g.slug),
      );
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycles'),
      ).toEqual([{ n: 2 }]);
    });
    it('PRAGMA has independent identity, no cycles, figures or mandate, and never resolves Amaru cycles', async () => {
      const pragma = (await service.findAll()).find((g) => g.slug === 'pragma');
      expect(pragma).toMatchObject({
        fundingModel: 'not-applicable',
        cycles: [],
        defaultCycle: null,
        reportedFigures: [],
        mechanism: null,
      });
      await expect(
        service.findCycle('pragma', '2025-treasury-withdrawal'),
      ).rejects.toMatchObject({ response: { code: 'unknown_cycle' } });
      const cycle = { ...catalogue.cycles[0], groupSlug: 'pragma' };
      await expect(
        seedFundingCatalogue(db, { groups: catalogue.groups, cycles: [cycle] }),
      ).rejects.toThrow('No-process');
      await expect(
        db.query(
          `INSERT INTO funding_cycles SELECT 'pragma',slug,position,start_date,end_date,record FROM funding_cycles WHERE group_slug='intersect' LIMIT 1`,
        ),
      ).rejects.toThrow('No-process');
    });
    it('rejects changing a group to no-process while retained stored cycles exist', async () => {
      const intersect = {
        ...catalogue.groups[0],
        fundingModel: 'not-applicable',
        fundingModelReason: 'Test no process',
        mechanism: null,
        filters: [],
        reportedFigures: [],
      };
      await expect(
        seedFundingCatalogue(db, { groups: [intersect], cycles: [] }),
      ).rejects.toThrow('No-process');
      expect((await service.findAll())[0].fundingModel).toBe('per-proposal');
    });
    it('migration refuses a pre-existing PRAGMA process with a retained cycle, atomically', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      await r.startTransaction();
      try {
        await new FundingDirectoryIdentity1796389800000().down(r);
        await r.query(
          `INSERT INTO funding_groups SELECT 'pragma',4,record FROM funding_groups WHERE slug='amaru'`,
        );
        await r.query(
          `INSERT INTO funding_cycles SELECT 'pragma',slug,position,start_date,end_date,record FROM funding_cycles WHERE group_slug='intersect' LIMIT 1`,
        );
        await new FundingDirectoryIdentity1796389800000().up(r);
        await expect(r.commitTransaction()).rejects.toThrow('No-process');
      } finally {
        if (r.isTransactionActive) await r.rollbackTransaction();
        await r.release();
      }
      expect(
        (await service.findAll()).find((g) => g.slug === 'pragma')?.cycles,
      ).toEqual([]);
    });
    it('forward migration down restores exact prior records and table schema, then up is repeatable', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      const snapshot = () =>
        db.query(
          'SELECT slug,position,record FROM funding_groups ORDER BY slug',
        );
      const before = await snapshot();
      await r.startTransaction();
      try {
        await new FundingDirectoryIdentity1796389800000().down(r);
        await r.commitTransaction();
      } catch (e) {
        await r.rollbackTransaction();
        throw e;
      }
      const restored = await snapshot();
      expect(restored).toEqual(
        original.groups
          .map(({ slug, position, ...record }) => ({ slug, position, record }))
          .sort((a, b) => a.slug.localeCompare(b.slug)),
      );
      expect(
        await db.query(
          `SELECT tablename FROM pg_tables WHERE schemaname=$1 AND tablename='funding_directory_identity_previous'`,
          [schema],
        ),
      ).toEqual([]);
      await r.startTransaction();
      try {
        await new FundingDirectoryIdentity1796389800000().up(r);
        await r.commitTransaction();
      } catch (e) {
        await r.rollbackTransaction();
        throw e;
      } finally {
        await r.release();
      }
      expect(await snapshot()).toEqual(before);
    });
    it('public menu is ordered, cacheable and session independent', async () => {
      const r = await request(app.getHttpServer())
        .get('/funding-groups')
        .expect(200);
      expect(r.headers['cache-control']).toBe('public, max-age=60');
      expect(r.headers['set-cookie']).toBeUndefined();
      const { entries } = r.body as FundingDirectoryResponse;
      const intersect = entries.find((g) => g.slug === 'intersect');
      expect(intersect?.cycles.map((c) => c.slug)).toEqual([
        '2025-cardano-budget',
        'cardano-budget-2026',
      ]);
      expect(intersect?.defaultCycle).toBe('cardano-budget-2026');
      expect(entries.find((g) => g.slug === 'amaru')).toMatchObject({
        cycles: [],
        defaultCycle: null,
      });
    });
    it('returns full cycle details, dated sources, threshold, mandate and action mapping', async () => {
      const r = await request(app.getHttpServer())
        .get('/funding-groups/intersect/cycles/2025-cardano-budget')
        .expect(200);
      expect(r.body.group.filters).toEqual(catalogue.groups[0].filters);
      expect(r.body.cycle.steps).toEqual(catalogue.cycles[0].steps);
      expect(r.body.cycle.actions).toHaveLength(40);
      expect(r.body.cycle.actions.map((a) => a.id)).toContain(
        r.body.cycle.mandateActionId,
      );
      expect(r.body.cycle.startDate).toBe('2025-04-01');
      expect(r.body.cycle.endDate).toBe('2025-05-05');
      expect(r.body.cycle.sources.every((s) => s.readAt && s.url)).toBe(true);
    });
    it('distinguishes known PRAGMA without a cycle from unknown group/cycle bodies', async () => {
      const g = await request(app.getHttpServer())
        .get('/funding-groups/pragma/cycles/round-1')
        .expect(404);
      expect(g.body.code).toBe('unknown_cycle');
      const c = await request(app.getHttpServer())
        .get('/funding-groups/intersect/cycles/round-1')
        .expect(404);
      expect(c.body).toMatchObject({
        code: 'unknown_cycle',
        cycle: 'round-1',
        group: 'intersect',
      });
    });
    it('idempotent and concurrent imports leave exactly one group, cycle and mapping row', async () => {
      await Promise.all([
        seedFundingCatalogue(db, catalogue),
        seedFundingCatalogue(db, catalogue),
      ]);
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_groups'),
      ).toEqual([{ n: 5 }]);
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycles'),
      ).toEqual([{ n: 2 }]);
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycle_actions'),
      ).toEqual([{ n: 52 }]);
    });
    it('seed validation rejects absent dates before writing any rows', async () => {
      await expect(
        seedFundingCatalogue(db, {
          ...catalogue,
          cycles: [...catalogue.cycles, ...deferred],
        }),
      ).rejects.toThrow(/amaru-treasury-withdrawal-2025.*startDate/);
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycles'),
      ).toEqual([{ n: 2 }]);
    });
    it.each(['start_date', 'end_date'])(
      'database rejects missing %s independent of application validation',
      async (column) => {
        const start = column === 'start_date' ? null : '2026-01-01',
          end = column === 'end_date' ? null : '2026-01-02';
        await expect(
          db.query(
            `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES('intersect','invalid',90,$1,$2,'{}')`,
            [start, end],
          ),
        ).rejects.toThrow(column);
      },
    );
    it('database rejects reversed and infinite dates', async () => {
      for (const [start, end] of [
        ['2026-01-02', '2026-01-01'],
        ['-infinity', 'infinity'],
      ])
        await expect(
          db.query(
            `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES('intersect','invalid',90,$1,$2,'{}')`,
            [start, end],
          ),
        ).rejects.toThrow('funding_cycle_dates');
    });
    it('an additional group is only data; opaque slug ordering and default ignore slug dates', async () => {
      const group = {
        ...catalogue.groups[1],
        slug: 'fifth-group',
        relationships: [],
        name: 'Fifth group',
        position: 5,
      };
      const older = {
        ...catalogue.cycles[0],
        groupSlug: group.slug,
        slug: '2099',
        position: 1,
      };
      const newer = {
        ...catalogue.cycles[0],
        groupSlug: group.slug,
        slug: 'round-z',
        position: 2,
      };
      const empty = {
        ...catalogue.cycles[0],
        groupSlug: group.slug,
        slug: 'a-newer-empty',
        position: 3,
        actions: [],
        mandateActionId: null,
      };
      await seedFundingCatalogue(db, {
        groups: [group],
        cycles: [newer, empty, older],
      });
      const fifth = (await service.findAll())[5];
      expect(fifth.cycles.map((c) => c.slug)).toEqual([
        '2099',
        'round-z',
        'a-newer-empty',
      ]);
      expect(fifth.defaultCycle).toBe('round-z');
      expect(
        (await service.findCycle(group.slug, 'round-z')).group
          .relatedOrganisation?.name,
      ).toBe('PRAGMA');
    });
    it('all deferred agreed slugs resolve only with dates explicitly supplied by a fixture, and not under another group', async () => {
      const dated = deferred.map((c) => ({
        ...c,
        startDate: '2025-01-01',
        endDate: '2026-12-31',
      }));
      await seedFundingCatalogue(db, {
        groups: catalogue.groups,
        cycles: dated,
      });
      for (const c of dated) {
        const record = await service.findCycle(c.groupSlug, c.slug);
        expect(record.cycle.startDate).toBe('2025-01-01');
        await expect(
          service.findCycle('fifth-group', c.slug),
        ).rejects.toMatchObject({ response: { code: 'unknown_cycle' } });
      }
      expect(
        (
          await service.findCycle('cardano-builder-dao', 'round-1')
        ).cycle.reportedFigures.some((f) => f.value === 5541335),
      ).toBe(true);
    });
    it('a late SQL failure rolls the entire import back and position swaps are atomic', async () => {
      const fifth = {
        ...catalogue.groups[1],
        slug: 'fifth-group',
        relationships: [],
        name: 'Before failure',
        position: 5,
      };
      // A new group collides only at deferred constraint commit, after earlier updates.
      await expect(
        seedFundingCatalogue(db, {
          groups: [
            { ...fifth, name: 'Must roll back' },
            { ...fifth, slug: 'collision', position: 0 },
          ],
          cycles: [],
        }),
      ).rejects.toThrow();
      expect((await service.findAll())[5].name).toBe('Fifth group');
      const [a, b] = catalogue.groups;
      await seedFundingCatalogue(db, {
        groups: [
          { ...a, position: b.position },
          { ...b, position: a.position, relationships: [] },
        ],
        cycles: [],
      });
      expect((await service.findAll()).slice(0, 2).map((g) => g.slug)).toEqual([
        b.slug,
        a.slug,
      ]);
      await seedFundingCatalogue(db, { groups: catalogue.groups, cycles: [] });
    });
    it('seed removes superseded action membership only in the explicitly imported cycle', async () => {
      const c = { ...catalogue.cycles[1], actions: [], mandateActionId: null };
      await seedFundingCatalogue(db, { groups: catalogue.groups, cycles: [c] });
      expect(
        (await service.findCycle(c.groupSlug, c.slug)).cycle.actions,
      ).toEqual([]);
      expect((await service.findAll())[0].defaultCycle).toBe(
        '2025-cardano-budget',
      );
    });
    it('preserves a stored proposal list when reseeding a cycle without it', async () => {
      const cycle = {
        ...catalogue.cycles[0],
        slug: 'preserve-list',
        position: 99,
      };
      const key = [cycle.groupSlug, cycle.slug];
      await seedFundingCatalogue(db, { ...catalogue, cycles: [cycle] });
      const list = { rows: [{ id: 'existing' }] };
      try {
        await db.query(
          `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$3::jsonb) WHERE group_slug=$1 AND slug=$2`,
          [...key, JSON.stringify(list)],
        );
        await seedFundingCatalogue(db, { ...catalogue, cycles: [cycle] });
        expect(
          await db.query(
            `SELECT record->'proposalList' AS list FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
            key,
          ),
        ).toEqual([{ list }]);
      } finally {
        await db.query(
          'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug=$2',
          key,
        );
      }
    });
    it('mirrors declared links, keeps discovered identities, rejects rebinding and preserves a frozen cycle', async () => {
      const cycle = {
        ...catalogue.cycles[0],
        slug: 'frozen-upstream',
        position: 99,
      };
      const key = [cycle.groupSlug, cycle.slug];
      const upstream = { moduleVoteSlug: 'budget-2026' };
      const seed = (input: unknown) =>
        seedFundingCatalogue(db, { ...catalogue, cycles: [input] });
      await seed({ ...cycle, upstream });
      expect(
        await db.query(
          'SELECT module_vote_slug, ballot_id FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2',
          key,
        ),
      ).toEqual([
        { module_vote_slug: upstream.moduleVoteSlug, ballot_id: null },
      ]);
      await db.query(
        `UPDATE budget_upstream_source SET ballot_id='discovered', module_vote_id='module-id', last_error='retry', etags='{"ballot":"etag"}' WHERE group_slug=$1 AND cycle_slug=$2`,
        key,
      );
      const source = () =>
        db.query(
          'SELECT * FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2',
          key,
        );
      const discovered = await source();
      await seed({ ...cycle, upstream });
      await seed(cycle);
      expect(await source()).toEqual(discovered);
      await expect(
        seed({
          ...cycle,
          label: 'must roll back',
          upstream: { ...upstream, ballotId: 'other' },
        }),
      ).rejects.toThrow(/conflicting upstream source/);
      expect(await source()).toEqual(discovered);
      const cycleRecord = async () => {
        const [row]: {
          record: {
            label: string;
            state: string;
            proposalList?: unknown;
            upstream?: unknown;
          };
        }[] = await db.query(
          'SELECT record FROM funding_cycles WHERE group_slug=$1 AND slug=$2',
          key,
        );
        return row.record;
      };
      expect((await cycleRecord()).label).toBe(cycle.label);
      expect((await cycleRecord()).upstream).toBeUndefined();
      const list = { rows: [{ id: 'existing' }] };
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$3::jsonb) WHERE group_slug=$1 AND slug=$2`,
        [...key, JSON.stringify(list)],
      );
      await db.query(
        'UPDATE budget_upstream_source SET frozen_at=now() WHERE group_slug=$1 AND cycle_slug=$2',
        key,
      );
      const frozen = await source();
      await seed({ ...cycle, upstream, state: 'open' });
      expect(await cycleRecord()).toMatchObject({
        state: 'closed',
        proposalList: list,
      });
      expect(await source()).toEqual(frozen);
    });
    it('migration down removes only owned tables and up recreates the initial catalogue', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new BudgetUpstreamStorage1797001009000().down(r);
        await new FundingDirectoryIdentity1796389800000().down(r);
        await new FundingGroups1796175000000().down(r);
        await new FundingGroups1796175000000().up(r);
        await new FundingDirectoryIdentity1796389800000().up(r);
        await new BudgetUpstreamStorage1797001009000().up(r);
      } finally {
        await r.release();
      }
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycles'),
      ).toEqual([{ n: 2 }]);
    });
    it('the migration load is identical to a validated seed import of the same catalogue', async () => {
      const snapshot = async () =>
        Promise.all(
          [
            'SELECT slug, position, record FROM funding_groups ORDER BY slug',
            'SELECT group_slug, slug, position, start_date::text, end_date::text, record FROM funding_cycles ORDER BY group_slug, slug',
            'SELECT group_slug, cycle_slug, action_id, mark, source, read_at::text FROM funding_cycle_actions ORDER BY 1, 2, 3',
          ].map((sql) => db.query(sql)),
        );
      const migrated = await snapshot();
      expect(migrated[2]).toHaveLength(52);
      await seedFundingCatalogue(db, catalogue);
      expect(await snapshot()).toEqual(migrated);
    });
  },
);
