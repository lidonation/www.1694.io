import 'reflect-metadata';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import { Test } from '@nestjs/testing';
import { Logger, type INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import { FundingDirectoryController } from './funding-directory.controller';
import { FundingDirectoryService } from './funding-directory.service';
import { FundingGroupsService } from './funding-groups.service';
import { CycleSummaryService } from './cycle-summary.service';
import { cycleFigures } from './chain-vendor-contracts';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import type { FundingDirectoryResponse } from './funding-directory.contract';
import { seedFundingCatalogue } from './funding-groups.seed';
import rawCatalogue from './data/catalogue-v2.json';
import { catalogueSchema } from './funding-groups.schema';
import { failed } from './cycle-summary-evidence';
const catalogue = catalogueSchema.parse(rawCatalogue);
import deferred from './data/deferred-cycles.json';

// A fresh local/CI schema; never a deployed database or a shared schema.
describe.skipIf(!process.env.FUNDING_TEST_DATABASE_URL)(
  'funding directory #526 PostgreSQL and HTTP',
  () => {
    let db: DataSource,
      admin: DataSource,
      app: INestApplication,
      summaries: CycleSummaryService;
    const schema = `directory_${randomUUID().replaceAll('-', '')}`;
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
      try {
        await new FundingGroups1796175000000().up(runner);
        await new FundingDirectoryIdentity1796389800000().up(runner);
        await new BudgetUpstreamStorage1797001009000().up(runner);
      } finally {
        await runner.release();
      }
      summaries = new CycleSummaryService(
        new FundingGroupsService(db),
        {
          read: () =>
            Promise.resolve(cycleFigures(emptyTreasuryRecord(), [], [], null)),
        },
        () => Promise.resolve(undefined),
      );
      const module = await Test.createTestingModule({
        controllers: [FundingDirectoryController],
        providers: [
          {
            provide: FundingDirectoryService,
            useValue: new FundingDirectoryService(
              new FundingGroupsService(db),
              summaries,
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
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-19T12:00:00Z'));
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });
    const read = async (query: Record<string, string> = {}) => {
      const response = await request(app.getHttpServer() as Server)
        .get('/funding-groups')
        .query(query)
        .expect(200);
      return { response, body: response.body as FundingDirectoryResponse };
    };
    const slugs = (body: FundingDirectoryResponse) =>
      body.entries.map((g) => g.slug);

    it('counts directory entries and orders published names alphabetically, never money', async () => {
      const { body, response } = await read();
      expect(body.total).toBe(5);
      expect(body.count).toBe(5);
      expect(body.entries.map((g) => g.name)).toEqual([
        'AlphaGrowth',
        'Amaru',
        'Cardano Builder DAO',
        'Intersect',
        'PRAGMA',
      ]);
      expect(Object.keys(body).sort()).toEqual(['count', 'entries', 'total']);
      expect(response.headers['cache-control']).toBe('public, max-age=60');
      const amaru = body.entries.find((g) => g.slug === 'amaru');
      expect(amaru).toMatchObject({
        kind: 'Group',
        kindLabel: 'Open-source project',
        identitySource: catalogue.groups[1].identitySource,
        relationships: catalogue.groups[1].relationships,
        logo: catalogue.groups[1].logo,
        fundingRole: {
          label: 'Role unverified',
          facts: catalogue.groups[1].fundingRoles,
        },
      });
    });
    it.each([
      ['  iNtErSeCt  ', ['intersect']],
      ['BUILDING ON CARDANO', ['cardano-builder-dao']],
      ['Amaru node', ['amaru']],
      ['treasury', []],
      ['https://', []],
      ['%', []],
      ['_', []],
      ["' OR 1=1 --", []],
      [
        '   ',
        ['alphagrowth', 'amaru', 'cardano-builder-dao', 'intersect', 'pragma'],
      ],
    ])('searches names and curated aliases only: %s', async (q, expected) => {
      const { body } = await read({ q });
      expect(slugs(body)).toEqual(expected);
      expect(body.total).toBe(5);
      expect(body.count).toBe(expected.length);
    });
    it.each([
      ['mbo', ['intersect', 'pragma']],
      ['dao', ['cardano-builder-dao']],
      ['group', ['alphagrowth', 'amaru']],
    ])('filters kind %s', async (kind, expected) => {
      const { body } = await read({ kind });
      expect(slugs(body)).toEqual(expected);
      expect(body.count).toBe(expected.length);
    });
    it('filters only confirmed roles and combines name, kind and role with AND', async () => {
      for (const [role, expected] of [
        ['administrator', ['alphagrowth', 'cardano-builder-dao', 'intersect']],
        ['recipient', []],
        ['both', []],
      ] as const) {
        const { body } = await read({ role });
        expect(slugs(body)).toEqual(expected);
      }
      const { body } = await read({
        q: '  BUILDER ',
        kind: 'dao',
        role: 'administrator',
      });
      expect(body).toMatchObject({
        total: 5,
        count: 1,
        entries: [
          {
            slug: 'cardano-builder-dao',
            fundingRole: {
              label: 'Administrator',
              facts: catalogue.groups[2].fundingRoles,
            },
          },
        ],
      });
      expect(
        (await read({ q: 'builder', kind: 'mbo', role: 'administrator' })).body,
      ).toEqual({ total: 5, count: 0, entries: [] });
    });
    it('supports recipient-only and both independently from a process or kind', async () => {
      const groups = structuredClone(catalogue.groups);
      const evidence = [groups[0].identitySource];
      groups[0].fundingRoles.recipient = { status: 'confirmed', evidence };
      groups[2].fundingRoles.recipient = { status: 'confirmed', evidence };
      groups[2].fundingRoles.administrator = { status: 'none', evidence };
      await seedFundingCatalogue(db, { groups, cycles: [] });
      try {
        for (const [role, expected] of [
          ['recipient', ['cardano-builder-dao', 'intersect']],
          ['both', ['intersect']],
          ['administrator', ['alphagrowth', 'intersect']],
        ] as const) {
          expect(slugs((await read({ role })).body)).toEqual(expected);
        }
        expect(
          (await read({ role: 'both', kind: 'mbo', q: 'intersect' })).body
            .entries[0].fundingRole.label,
        ).toBe('Recipient and administrator');
      } finally {
        await seedFundingCatalogue(db, {
          groups: catalogue.groups,
          cycles: [],
        });
      }
    });
    it.each([
      'kind=unknown',
      'role=unknown',
      'kind=',
      'role=',
      'kind=mbo&kind=dao',
      'role=both&role=recipient',
      'q=a&q=b',
      'q=' + 'a'.repeat(201),
    ])('returns a 400 naming the invalid field: %s', async (query) => {
      const response = await request(app.getHttpServer() as Server)
        .get('/funding-groups?' + query)
        .expect(400);
      expect((response.body as { message: string }).message).toContain(
        query.split('=')[0],
      );
    });
    it('has no active filter and PRAGMA summary has no numeric fields, cycles or figures', async () => {
      const { body } = await read({ active: 'true' });
      expect(body.count).toBe(5);
      const pragma = body.entries.find((g) => g.slug === 'pragma');
      expect(pragma.fundingSummary).toEqual({
        state: 'not-applicable',
        model: 'not-applicable',
        label: 'Not applicable',
        reason: catalogue.groups[4].fundingModelReason,
      });
      const hasNumber = (v: unknown): boolean =>
        typeof v === 'number' ||
        (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) ||
        (typeof v === 'object' &&
          v !== null &&
          Object.values(v).some(hasNumber));
      expect(hasNumber(pragma.fundingSummary)).toBe(false);
      expect(pragma.cycles).toEqual([]);
      expect(pragma.fundingRole.label).toBe('No funding role');
    });
    it('labels closed history explicitly and never treats the latest published cycle as current', async () => {
      const { body } = await read({ q: 'intersect' });
      expect(body.entries[0].fundingSummary).toMatchObject({
        state: 'unavailable',
        label: 'Current cycle unavailable',
        historical: {
          scope: 'Historical',
          cycle: {
            slug: 'cardano-budget-2026',
            state: 'closed',
            label: catalogue.cycles[1].label,
          },
          kind: 'closed-per-proposal',
          cards: {
            awardedAndDistributed: {
              awarded: {
                state: 'measured',
                value: '36724179000000',
                source: {
                  url: 'https://api.koios.rest/api/v1/proposal_list',
                  readAt: '2026-11-19',
                },
              },
            },
          },
        },
      });
      expect(body.entries[0].fundingSummary).not.toHaveProperty('current');
    });
    it('keeps unresolved dates unavailable with no current-cycle figure', async () => {
      expect(
        (await read({ q: 'AlphaGrowth' })).body.entries[0].fundingSummary,
      ).toEqual({
        state: 'unavailable',
        model: 'lump-sum',
        label: 'Current cycle unavailable',
        reason: 'Dates not confirmed.',
        historical: null,
      });
    });
    it.each(['2026-04-16', '2026-06-12'])(
      'includes sourced current per-proposal cards on the inclusive date boundary %s',
      async (date) => {
        vi.setSystemTime(new Date(date + 'T12:00:00Z'));
        expect(
          (await read({ q: 'Intersect' })).body.entries[0].fundingSummary,
        ).toMatchObject({
          state: 'available',
          model: 'per-proposal',
          current: {
            scope: 'Current',
            cycle: {
              slug: 'cardano-budget-2026',
              startDate: '2026-04-16',
              endDate: '2026-06-12',
              state: 'closed',
            },
            kind: 'closed-per-proposal',
            cards: {
              reachedChain: {
                linked: { state: 'measured', source: { readAt: '2026-11-19' } },
              },
            },
          },
        });
      },
    );
    it('does not promote a future dated cycle to current', async () => {
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
      expect(
        (await read({ q: 'Intersect' })).body.entries[0].fundingSummary,
      ).toMatchObject({ state: 'unavailable', historical: null });
    });
    it('returns the lump-sum model without inventing unpublished recipient payments', async () => {
      const cycle = {
        ...deferred.find((c) => c.groupSlug === 'alphagrowth'),
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      };
      await seedFundingCatalogue(db, {
        groups: catalogue.groups,
        cycles: [cycle],
      });
      try {
        expect(
          (await read({ q: 'AlphaGrowth' })).body.entries[0].fundingSummary,
        ).toMatchObject({
          state: 'available',
          model: 'lump-sum',
          current: {
            scope: 'Current',
            cycle: { slug: cycle.slug },
            kind: 'lump-sum',
            cards: {
              lumpSum: {
                received: {
                  state: 'measured',
                  source: { readAt: '2026-11-19' },
                },
              },
              distribution: {
                distributed: {
                  state: 'not published',
                  reason: 'Recipient awards and payments are not published.',
                },
              },
            },
          },
        });
      } finally {
        await db.query(
          'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug=$2',
          [cycle.groupSlug, cycle.slug],
        );
      }
    });
    it('keeps partial failed figures distinct and does not cache them', async () => {
      const summary = await summaries.read('intersect', 'cardano-budget-2026');
      if (summary.kind !== 'closed-per-proposal')
        throw new Error('Expected closed summary fixture');
      summary.cards.awardedAndDistributed.awarded = failed(
        'Unavailable evidence',
      );
      vi.spyOn(summaries, 'read').mockResolvedValueOnce(summary);
      const { body, response } = await read({ q: 'Intersect' });
      expect(body.entries[0].fundingSummary).toMatchObject({
        state: 'unavailable',
        historical: {
          scope: 'Historical',
          cards: {
            awardedAndDistributed: {
              awarded: {
                state: 'failed',
                reason: 'Unavailable evidence',
              },
            },
          },
        },
      });
      const result = body.entries[0].fundingSummary;
      if (result.state !== 'unavailable' || !result.historical)
        throw new Error('Expected historical summary');
      expect(result.historical.cards).not.toHaveProperty(
        'awardedAndDistributed.awarded.value',
      );
      expect(response.headers['cache-control']).toBe('no-store');
    });
    it('preserves identity when summary reads fail and never caches the failure', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      vi.spyOn(summaries, 'read').mockRejectedValueOnce(
        new Error('private upstream details'),
      );
      const { body, response } = await read({ q: 'Intersect' });
      expect(body.entries[0].name).toBe('Intersect');
      expect(body.entries[0].fundingSummary).toEqual({
        state: 'unavailable',
        model: 'per-proposal',
        label: 'Current cycle unavailable',
        reason: 'Cycle figures could not be read.',
        historical: null,
        retryable: true,
      });
      expect(JSON.stringify(body)).not.toContain('private upstream');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('intersect');
      expect(warn.mock.calls[0][0]).toContain('private upstream details');
    });
  },
);
