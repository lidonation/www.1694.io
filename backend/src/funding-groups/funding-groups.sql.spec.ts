import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { seedFundingCatalogue } from './funding-groups.seed';
import { FundingGroupsService } from './funding-groups.service';
import { FundingGroupsController } from './funding-groups.controller';
import catalogue from './data/catalogue.json';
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
        await runner.commitTransaction();
      } catch (e) {
        await runner.rollbackTransaction();
        throw e;
      } finally {
        await runner.release();
      }
      service = new FundingGroupsService(db);
      const module = await Test.createTestingModule({
        controllers: [FundingGroupsController],
        providers: [{ provide: FundingGroupsService, useValue: service }],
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
    it('migration seeds four groups and only the two source-dated cycles', async () => {
      expect((await service.findAll()).map((g) => g.slug)).toEqual(
        catalogue.groups.map((g) => g.slug),
      );
      expect(
        await db.query('SELECT count(*)::int AS n FROM funding_cycles'),
      ).toEqual([{ n: 2 }]);
    });
    it('public menu is ordered, cacheable and session independent', async () => {
      const r = await request(app.getHttpServer())
        .get('/funding-groups')
        .expect(200);
      expect(r.headers['cache-control']).toBe('public, max-age=60');
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(r.body[0].cycles.map((c) => c.slug)).toEqual([
        '2025-cardano-budget',
        'cardano-budget-2026',
      ]);
      expect(r.body[0].defaultCycle).toBe('cardano-budget-2026');
      expect(r.body[1]).toMatchObject({ cycles: [], defaultCycle: null });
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
    it('has distinct unknown group/cycle bodies, no redirect for the old group name', async () => {
      const g = await request(app.getHttpServer())
        .get('/funding-groups/pragma/cycles/round-1')
        .expect(404);
      expect(g.body.code).toBe('unknown_group');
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
      ).toEqual([{ n: 4 }]);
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
    it('a fifth group is only data; opaque slug ordering and default ignore slug dates', async () => {
      const group = {
        ...catalogue.groups[1],
        slug: 'fifth-group',
        name: 'Fifth group',
        position: 4,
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
      const fifth = (await service.findAll())[4];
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
        name: 'Before failure',
        position: 4,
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
      expect((await service.findAll())[4].name).toBe('Fifth group');
      const [a, b] = catalogue.groups;
      await seedFundingCatalogue(db, {
        groups: [
          { ...a, position: b.position },
          { ...b, position: a.position },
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
    it('migration down removes only owned tables and up recreates the initial catalogue', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new FundingGroups1796175000000().down(r);
        await new FundingGroups1796175000000().up(r);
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
