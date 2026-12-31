import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import request from 'supertest';
import { GovernanceService } from 'src/governance/governance.service';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityPeople1798711300000 } from '../migrations/1798711300000-EntityPeople';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';
import type {
  EntityFigure,
  EntityFunds,
  EntityUsdmPayments,
} from './entity-funds.contract';
import type { CatalystProposalsService } from './catalyst-proposals.service';
import type { AwardsSummary } from './entity-awards.contract';
import type { EntityAwardsService } from './entity-awards.service';
import { EntityFundsService } from './entity-funds.service';
import { EntitiesController } from './entities.controller';
import { EntitiesService } from './entities.service';
import { entitiesQuerySchema } from './entities.schemas';
import { seedPeople } from './entity-people.seed';
import type { EntitiesPage } from './entities.types';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('entity directory (PostgreSQL and public HTTP)', () => {
  const schema = `entity_list_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource,
    runner: QueryRunner,
    app: INestApplication,
    service: EntitiesService;
  const epoch = vi.fn(() => Promise.resolve<number | null>(100));
  const readCatalyst = vi.fn<CatalystProposalsService['funding']>(() =>
    Promise.resolve(new Map()),
  );
  const query = vi.fn(
    <T>(sql: string, params?: unknown[]) =>
      runner.query(sql, params) as Promise<T>,
  );
  const readFunds = vi.fn(
    async (ids: string[]): Promise<Map<string, EntityFunds>> => {
      const groups = (await runner.query(
        'SELECT entity_id,group_slug FROM entity_groups WHERE entity_id=ANY($1::text[]) ORDER BY group_slug',
        [ids],
      )) as Array<{ entity_id: string; group_slug: string }>;
      return new Map(
        ids.map((id) => {
          const slugs = groups
            .filter((g) => g.entity_id === id)
            .map((g) => g.group_slug);
          return [
            id,
            slugs.length
              ? { kind: 'on group page', groups: slugs }
              : {
                  kind: 'figures',
                  awarded: { kind: 'not published' },
                  distributed: { kind: 'not published' },
                  returned: { kind: 'not published' },
                },
          ];
        }),
      );
    },
  );
  const noAwards: AwardsSummary = {
    sources: [],
    count: 0,
    lastAwardDate: null,
    unavailable: [],
  };
  const readAwards = vi.fn<EntityAwardsService['summaries']>((entities) =>
    Promise.resolve(new Map(entities.map(({ id }) => [id, noAwards]))),
  );
  const list = (input: Record<string, unknown> = {}) =>
    service.list(entitiesQuerySchema.parse({ sort: 'name', ...input }));
  const http = () => request(app.getHttpServer() as Server);
  const add = async (id: string, name: string) => {
    await runner.query(
      `INSERT INTO entities(id,slug,kind) VALUES($1,$2,'person');`,
      [id, id.replaceAll('_', '-')],
    );
    await runner.query(
      `INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)`,
      [id.replaceAll('_', '-'), id],
    );
    await runner.query(
      `INSERT INTO entity_details VALUES($1,'name',to_jsonb($2::text),'public_record','2026-11-19','Fixture record'),
      ($1,'description','"Description needle"','public_record','2026-11-19','Fixture record')`,
      [id, name],
    );
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(
      `CREATE SCHEMA "${schema}"; SET search_path TO "${schema}"`,
    );
    await new FundingGroups1796175000000().up(runner);
    await runner.startTransaction();
    await new EntityRegistry1796400000000().up(runner);
    await new EntityMerges1796425500000().up(runner);
    await new EntityTieRoles1797001008000().up(runner);
    await runner.commitTransaction();
    service = new EntitiesService(
      { query } as unknown as DataSource,
      { getChainEpoch: epoch } as unknown as GovernanceService,
      { read: readFunds } as unknown as EntityFundsService,
      { funding: readCatalyst } as unknown as CatalystProposalsService,
      { summaries: readAwards } as unknown as EntityAwardsService,
    );
    app = await createValidationTestApp(EntitiesController, [
      { provide: EntitiesService, useValue: service },
    ]);
  });
  beforeEach(async () => {
    epoch.mockResolvedValue(100);
    query.mockClear();
    readFunds.mockClear();
    readAwards.mockClear();
    await runner.startTransaction();
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
  });
  afterAll(async () => {
    await app?.close();
    if (runner) {
      await runner.query(`DROP SCHEMA "${schema}" CASCADE`);
      await runner.release();
    }
    if (db?.isInitialized) await db.destroy();
  });
  it('serves five card records publicly in A–Z order with fixed page size and counts', async () => {
    await add('ent_test', 'Ada Person');
    const response = await http()
      .get('/entities?pageSize=1&sort=money')
      .expect(200);
    const page = response.body as EntitiesPage;
    expect(page).toMatchObject({
      totalEntities: 5,
      totalItems: 5,
      currentPage: 1,
      itemsPerPage: 24,
      totalPages: 1,
    });
    expect(page.data.map((r) => r.name)).toEqual([
      'Ada Person',
      'AlphaGrowth',
      'Amaru',
      'Cardano Builder DAO',
      'Intersect',
    ]);
    expect(page.data[0]).toEqual({
      slug: 'ent-test',
      name: 'Ada Person',
      kind: 'person',
      status: 'unclaimed',
      logoAllowed: false,
      logo: null,
      governanceActionsCount: 0,
      actionsReceivedCount: 0,
      actionsAdministeredCount: 0,
      offChainProposalsCount: 0,
      awardedTotals: { totals: [] },
      paidTotals: { totals: [] },
      fundingSources: [],
      awardsCount: 0,
      lastAwardDate: null,
      awarded: { kind: 'not published' },
      catalystGroup: null,
      hasCatalystProposals: false,
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(readFunds).toHaveBeenCalledTimes(1);
    expect(readFunds.mock.calls[0][0]).toHaveLength(5);
  });
  it('names the curated Project Catalyst group, which need not share the slug', async () => {
    await runner.query(`INSERT INTO entities(id,slug,kind) VALUES('ent_blink','blink-labs','company');
      INSERT INTO entity_slugs(slug,entity_id) VALUES('blink-labs','ent_blink');
      INSERT INTO entity_details VALUES('ent_blink','name','"Blink Labs"','public_record','2026-11-19','Fixture record')`);
    const page = await list({ q: 'Blink' });
    expect(
      page.data.map((r) => [r.slug, r.catalystGroup, r.hasCatalystProposals]),
    ).toEqual([['blink-labs', 'blinklabs-io', true]]);
  });
  it('counts only listable named entities in the unfiltered total', async () => {
    await runner.query(`INSERT INTO entities(id,slug,kind) VALUES('ent_unnamed','unnamed','person');
      INSERT INTO entity_slugs(slug,entity_id) VALUES('unnamed','ent_unnamed')`);
    expect(await list()).toMatchObject({ totalEntities: 4, totalItems: 4 });
  });
  it('reads the chain epoch while the directory snapshot query runs', async () => {
    let release!: (epoch: number) => void;
    epoch.mockReturnValueOnce(
      new Promise<number>((resolve) => {
        release = resolve;
      }),
    );
    const pending = list();
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
    release(100);
    expect(await pending).toMatchObject({ chainEpoch: 100 });
  });
  it('never lists a person because of a role', async () => {
    const before = await list();
    await new EntityPeople1798711300000().up(runner);
    await seedPeople(runner.manager, {
      people: [
        {
          id: 'per_00000000000000a1',
          slug: 'invented-person',
          name: 'Invented Person',
          roles: [
            {
              entityId: 'ent_intersect',
              kind: 'founder',
              basis: 'public_record',
              recordedOn: '2026-12-31',
              evidence: 'https://example.test/team',
            },
          ],
        },
      ],
    });
    expect(await list()).toEqual(before);
    expect((await list({ q: 'Invented Person' })).totalItems).toBe(0);
  });
  it('combines literal names-only search, kind and claimed filters with AND', async () => {
    await add('ent_test', 'Ada Person');
    await runner.query(
      `UPDATE entities SET approved_claim_count=1 WHERE id='ent_test'`,
    );
    expect(
      await list({ q: '  ADA  ', kind: 'person', profile: 'claimed' }),
    ).toMatchObject({ totalEntities: 5, totalItems: 1 });
    expect((await list({ q: 'needle' })).data).toEqual([]);
    expect((await list({ q: 'Ada', profile: 'unclaimed' })).totalItems).toBe(0);
    expect((await list({ q: 'Ada', kind: 'company' })).totalItems).toBe(0);
    expect((await list({ kind: 'person' })).totalItems).toBe(1);
    expect((await list({ profile: 'unclaimed' })).totalItems).toBe(4);
  });
  it('treats SQL wildcard characters, escapes and injection-like text literally', async () => {
    await add('ent_test', 'A%_\\ name');
    expect((await list({ q: '%_\\' })).totalItems).toBe(1);
    expect((await list({ q: "' OR TRUE --" })).totalItems).toBe(0);
    expect((await list({ q: '  ' })).totalItems).toBe(5);
  });
  it('pages 512 equal names with immutable tie-breaks and retains counts past the end', async () => {
    await runner.query(
      `UPDATE entity_details SET value='"Equal name"' WHERE field='name'`,
    );
    for (let i = 0; i < 508; i++)
      await add(`ent_fixture_${String(i).padStart(3, '0')}`, 'Equal name');
    const first = await list(),
      second = await list({ page: 2 }),
      last = await list({ page: 22 });
    expect(first).toMatchObject({
      totalEntities: 512,
      totalItems: 512,
      totalPages: 22,
      itemsPerPage: 24,
    });
    expect(first.data).toHaveLength(24);
    expect(second.data).toHaveLength(24);
    expect(last.data).toHaveLength(8);
    expect(
      new Set([...first.data, ...second.data].map((r) => r.slug)).size,
    ).toBe(48);
    expect((await list()).data.map((r) => r.slug)).toEqual(
      first.data.map((r) => r.slug),
    );
    expect(await list({ page: 23 })).toMatchObject({
      totalEntities: 512,
      totalItems: 512,
      totalPages: 22,
      data: [],
    });
    expect(await list({ q: 'absent', page: 2 })).toMatchObject({
      totalEntities: 512,
      totalItems: 0,
      totalPages: 0,
      data: [],
    });
    expect(await list({ page: 375299968947542 })).toMatchObject({
      data: [],
      totalItems: 512,
    });
  });
  it('uses the three status projections, retaining a Last confirmed live link regardless of age', async () => {
    await runner.query(`UPDATE entities SET approved_claim_count=1 WHERE id IN ('ent_amaru','ent_intersect');
      UPDATE entities SET active_wallet_link_count=1 WHERE id='ent_intersect';
      INSERT INTO entity_records(entity_id,recorded_at,change,author) VALUES('ent_intersect','2024-01-01','Last confirmed','Public record')`);
    const page = await list();
    expect(page.data.find((r) => r.slug === 'intersect')?.status).toBe(
      'claimed_wallet_linked',
    );
    expect(page.data.find((r) => r.slug === 'amaru')?.status).toBe('claimed');
    expect(page.data.find((r) => r.slug === 'alphagrowth')?.status).toBe(
      'unclaimed',
    );
    expect((await list({ profile: 'claimed' })).totalItems).toBe(2);
    expect(JSON.stringify(page)).not.toContain('verified');
    expect(JSON.stringify(page)).not.toContain('approved_claim_count');
  });
  it('counts each network-qualified tie once without multiplying actions and proposals', async () => {
    await add('ent_test', 'Ada Person');
    const action = `${'a'.repeat(64)}#0`;
    await runner.query(
      `INSERT INTO entity_governance_actions VALUES
      ('ent_test','mainnet',$1,'public_record','2026-11-19','Fixture'),
      ('ent_test','preview',$1,'public_record','2026-11-19','Fixture');
      `,
      [action],
    );
    await runner.query(`INSERT INTO entity_proposals VALUES
      ('ent_test','mainnet','source','1','public_record','2026-11-19','Fixture'),
      ('ent_test','mainnet','source','2','public_record','2026-11-19','Fixture'),
      ('ent_test','preview','source','1','public_record','2026-11-19','Fixture')`);
    expect((await list({ q: 'Ada' })).data[0]).toMatchObject({
      governanceActionsCount: 2,
      offChainProposalsCount: 3,
    });
  });
  it('returns every published logo that carries its permission, as the profile does, and suppresses one without', async () => {
    const first = await list();
    expect(first.data.every((r) => r.logoAllowed && r.logo?.light)).toBe(true);
    await add('ent_test', 'Ada Person');
    await runner.query(`INSERT INTO entity_details SELECT 'ent_test',field,value,source,recorded_on,evidence
      FROM entity_details WHERE entity_id='ent_intersect' AND field='logo';
      UPDATE entity_details SET value=value || '{"permission":""}'::jsonb WHERE entity_id='ent_intersect' AND field='logo'`);
    const page = await list();
    expect(page.data.find((r) => r.slug === 'intersect')).toMatchObject({
      logoAllowed: false,
      logo: null,
    });
    // The catalogue import guards which identities may carry a logo; the read trusts its permission.
    expect(page.data.find((r) => r.slug === 'ent-test')).toMatchObject({
      logoAllowed: true,
      logo: { light: '/images/funding-groups/intersect-0.png', plate: 'light' },
    });
    expect(page.data.find((r) => r.slug === 'amaru')?.logoAllowed).toBe(true);
  });
  it('links every group page instead of duplicating its Awarded total', async () => {
    const row = (await list({ q: 'Intersect' })).data[0];
    expect(row.awarded).toMatchObject({
      kind: 'on group page',
      groups: ['intersect'],
    });
    expect(row.awarded).not.toHaveProperty('value');
    expect(row.awarded).not.toHaveProperty('amountLovelace');
    await runner.query(
      `INSERT INTO entity_groups VALUES('ent_intersect','amaru')`,
    );
    const awarded = (await list({ q: 'Intersect' })).data[0].awarded;
    expect(awarded).toMatchObject({
      groups: ['amaru', 'intersect'],
    });
  });
  it('keeps the public observation date on filtered/empty pages, never freshening with an edit or import', async () => {
    const first = await list();
    expect(first).toMatchObject({
      readAt: '2026-11-19',
      updatedAt: '2026-11-19T00:00:00.000Z',
      epoch: null,
      chainEpoch: 100,
      stale: null,
    });
    await runner.query(`UPDATE entity_details SET recorded_on='2026-12-04',source='entity' WHERE field='name';
      UPDATE entity_imports SET imported_at=now()`);
    expect(await list({ q: 'absent' })).toMatchObject({
      readAt: first.readAt,
      updatedAt: first.updatedAt,
      stale: null,
    });
    epoch.mockResolvedValue(null);
    expect(await list()).toMatchObject({ chainEpoch: null, stale: null });
  });
  it.each<EntityFigure>([
    {
      kind: 'amount',
      amount: '9007199254740993',
      source: { kind: 'entity', recordedOn: '2026-11-19' },
    },
    {
      kind: 'zero',
      amount: '0',
      source: { kind: 'on chain', readAt: '2026-11-19' },
    },
    { kind: 'not published' },
    { kind: 'not attributable', reason: 'shared-between-entities' },
  ])('embeds the shared Awarded figure unchanged: $kind', async (awarded) => {
    await add('ent_test', 'Ada Person');
    readFunds.mockResolvedValueOnce(
      new Map([
        [
          'ent_test',
          {
            kind: 'figures',
            awarded,
            distributed: { kind: 'not published' },
            returned: { kind: 'not published' },
          },
        ],
      ]),
    );
    expect((await list({ q: 'Ada' })).data[0].awarded).toEqual(awarded);
    expect(readFunds).toHaveBeenCalledExactlyOnceWith(['ent_test']);
  });
  const tieActions = async (id: string, count: number) => {
    for (let i = 0; i < count; i++)
      await runner.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
        VALUES($1,'mainnet',$2,'public_record','2026-12-02','fixture')`,
        [id, `${id.slice(-1).repeat(64)}#${i}`],
      );
  };
  it('sorts by most proposals first, name breaking ties', async () => {
    await add('ent_sort_a', 'Sort Alpha');
    await add('ent_sort_b', 'Sort Bravo');
    await add('ent_sort_c', 'Sort Charlie');
    await tieActions('ent_sort_b', 2);
    await tieActions('ent_sort_c', 2);
    const page = await list({ q: 'Sort', sort: 'proposals' });
    expect(page.data.map((r) => r.slug)).toEqual([
      'ent-sort-b',
      'ent-sort-c',
      'ent-sort-a',
    ]);
  });
  it('sorts by off-chain proposals alone, without the governance actions `proposals` adds', async () => {
    await add('ent_sort_a', 'Sort Alpha');
    await add('ent_sort_b', 'Sort Bravo');
    await tieActions('ent_sort_a', 3);
    await runner.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        VALUES('ent_sort_b','mainnet','fixture','1','public_record','2026-12-02','fixture')`,
    );
    const order = async (query: Record<string, string>) =>
      (await list({ q: 'Sort', ...query })).data.map((row) => row.slug);
    expect(await order({ sort: 'proposals' })).toEqual([
      'ent-sort-a',
      'ent-sort-b',
    ]);
    expect(await order({ sort: 'off-chain-proposals' })).toEqual([
      'ent-sort-b',
      'ent-sort-a',
    ]);
    expect(await order({ sort: 'off-chain-proposals', dir: 'asc' })).toEqual([
      'ent-sort-a',
      'ent-sort-b',
    ]);
  });
  it('adds Project Catalyst to the awarded totals and their order', async () => {
    await add('ent_all_a', 'Every Alpha');
    await add('ent_all_b', 'Every Bravo');
    const funds = (ada: string): EntityFunds => ({
      kind: 'figures',
      awarded: {
        kind: 'amount',
        amount: `${ada}000000`,
        source: { kind: 'on chain', readAt: '2026-12-01' },
      },
      awards: { totals: [{ ticker: 'ADA', amount: ada }] },
      distributed: { kind: 'not published' },
      returned: { kind: 'not published' },
    });
    readFunds.mockResolvedValueOnce(
      new Map([
        ['ent_all_a', funds('5')],
        ['ent_all_b', funds('90')],
      ]),
    );
    readCatalyst.mockResolvedValueOnce(
      new Map([
        [
          'ent-all-a',
          {
            totals: [
              { currency: 'ADA', awarded: 100, received: 0 },
              { currency: 'USD', awarded: 7, received: 0 },
            ],
            unpublished: false,
            readAt: '2026-12-31T05:05:00.000Z',
          },
        ],
      ]),
    );
    const { data, catalystReadAt } = await list({
      q: 'Every',
      sort: 'awarded',
    });
    expect(catalystReadAt).toBe('2026-12-31T05:05:00.000Z');
    expect(data.map((r) => [r.slug, r.awardedTotals])).toEqual([
      [
        'ent-all-a',
        {
          totals: [
            { ticker: 'ADA', amount: '105' },
            { ticker: 'USD', amount: '7' },
          ],
        },
      ],
      ['ent-all-b', { totals: [{ ticker: 'ADA', amount: '90' }] }],
    ]);
  });
  it('sorts by largest Awarded first, unshown amounts last', async () => {
    await add('ent_sort_a', 'Sort Alpha');
    await add('ent_sort_b', 'Sort Bravo');
    await add('ent_sort_c', 'Sort Charlie');
    const amount = (lovelace: string): EntityFunds => ({
      kind: 'figures',
      awarded: {
        kind: 'amount',
        amount: lovelace,
        source: { kind: 'on chain', readAt: '2026-12-01' },
      },
      awards: {
        totals: [
          { ticker: 'ADA', amount: String(Number(lovelace) / 1_000_000) },
        ],
      },
      distributed: { kind: 'not published' },
      returned: { kind: 'not published' },
    });
    readFunds.mockResolvedValueOnce(
      new Map<string, EntityFunds>([
        ['ent_sort_a', amount('5000000')],
        ['ent_sort_b', { kind: 'on group page', groups: ['b'] }],
        ['ent_sort_c', amount('90000000')],
      ]),
    );
    const page = await list({ q: 'Sort', sort: 'awarded' });
    expect(page.data.map((r) => r.slug)).toEqual([
      'ent-sort-c',
      'ent-sort-a',
      'ent-sort-b',
    ]);
    expect(page.totalItems).toBe(3);
  });
  it('gives what was paid in USDM beside Awarded, and keeps it out of the order (#884)', async () => {
    await add('ent_sort_a', 'Sort Alpha');
    await add('ent_sort_b', 'Sort Bravo');
    const paidInUsdm: EntityUsdmPayments = {
      kind: 'amount',
      currency: 'USDM',
      amount: '791390.75',
      source: { kind: 'reported', reports: [], readAt: '2026-12-28' },
    };
    const nothing = { kind: 'not published' } as const;
    const figures = { distributed: nothing, returned: nothing };
    readFunds.mockResolvedValueOnce(
      new Map<string, EntityFunds>([
        [
          'ent_sort_a',
          { kind: 'figures', awarded: nothing, ...figures, paidInUsdm },
        ],
        [
          'ent_sort_b',
          {
            kind: 'figures',
            awarded: {
              kind: 'amount',
              amount: '1',
              source: { kind: 'on chain', readAt: '2026-12-01' },
            },
            awards: { totals: [{ ticker: 'ADA', amount: '0.000001' }] },
            ...figures,
          },
        ],
      ]),
    );
    const { data } = await list({ q: 'Sort', sort: 'awarded' });
    expect(data.map((r) => [r.slug, r.paidInUsdm])).toEqual([
      ['ent-sort-b', undefined],
      ['ent-sort-a', paidInUsdm],
    ]);
  });
  describe('table columns (#912)', () => {
    const tie = (id: string, ref: string, role: string) =>
      runner.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
         VALUES($1,'mainnet',$2,'public_record','2026-12-02','fixture',$3)`,
        [id, `${ref.repeat(64)}#0`, role],
      );
    const slugs = async (input: Record<string, unknown>) =>
      (await list({ q: 'Tab', ...input })).data.map(({ name }) =>
        name.slice(4),
      );
    const rows = async (...names: string[]) => {
      for (const name of names)
        await add(`ent_row_${name.toLowerCase()}`, `Tab ${name}`);
    };
    const funds = (
      awarded: Record<string, string>,
      paidLovelace?: string,
    ): EntityFunds => ({
      kind: 'figures',
      awarded: { kind: 'not published' },
      awards: {
        totals: Object.entries(awarded).map(([ticker, amount]) => ({
          ticker,
          amount,
        })),
        items: [
          { kind: 'action', id: 'a', title: null, notCounted: 'unpublished' },
        ],
      },
      distributed: paidLovelace
        ? {
            kind: 'amount',
            amount: paidLovelace,
            source: { kind: 'on chain', readAt: '2026-12-01' },
          }
        : { kind: 'not published' },
      returned: { kind: 'not published' },
    });
    const withFunds = (byName: Record<string, EntityFunds>) =>
      readFunds.mockResolvedValueOnce(
        new Map(
          Object.entries(byName).map(([name, value]) => [
            `ent_row_${name.toLowerCase()}`,
            value,
          ]),
        ),
      );

    it('counts an action received apart from one administered', async () => {
      await rows('A', 'B');
      await tie('ent_row_a', 'a', 'recipient');
      await tie('ent_row_a', 'b', 'administrator');
      await tie('ent_row_a', 'c', 'administrator');
      await tie('ent_row_b', 'd', 'recipient');
      await tie('ent_row_b', 'e', 'recipient');
      const { data } = await list({ q: 'Tab' });
      expect(data).toMatchObject([
        {
          governanceActionsCount: 3,
          actionsReceivedCount: 1,
          actionsAdministeredCount: 2,
        },
        {
          governanceActionsCount: 2,
          actionsReceivedCount: 2,
          actionsAdministeredCount: 0,
        },
      ]);
      expect(await slugs({ sort: 'received' })).toEqual(['B', 'A']);
      expect(await slugs({ sort: 'received', dir: 'asc' })).toEqual(['A', 'B']);
      expect(await slugs({ sort: 'administered' })).toEqual(['A', 'B']);
      expect(await slugs({ sort: 'administered', dir: 'asc' })).toEqual([
        'B',
        'A',
      ]);
      expect(await slugs({ sort: 'proposals', dir: 'asc' })).toEqual([
        'B',
        'A',
      ]);
      expect(await slugs({ sort: 'name', dir: 'desc' })).toEqual(['B', 'A']);
    });

    it('sorts by one currency, with entities that have none of it last, and converts nothing', async () => {
      await rows('A', 'B', 'C', 'D');
      const figures = {
        A: funds({ ADA: '900' }),
        B: funds({ ADA: '70000', USDM: '791390.75' }),
        C: funds({ USDM: '1000' }),
        D: funds({ USD: '5000000' }),
      };
      withFunds(figures);
      const { data } = await list({
        q: 'Tab',
        sort: 'awarded',
        currency: 'USDM',
      });
      expect(data.map((r) => [r.name, r.awardedTotals.totals])).toEqual([
        [
          'Tab B',
          [
            { ticker: 'ADA', amount: '70000' },
            { ticker: 'USDM', amount: '791390.75' },
          ],
        ],
        ['Tab C', [{ ticker: 'USDM', amount: '1000' }]],
        ['Tab A', [{ ticker: 'ADA', amount: '900' }]],
        ['Tab D', [{ ticker: 'USD', amount: '5000000' }]],
      ]);
      withFunds(figures);
      expect(
        await slugs({ sort: 'awarded', currency: 'USDM', dir: 'asc' }),
      ).toEqual(['C', 'B', 'A', 'D']);
      withFunds(figures);
      expect(await slugs({ sort: 'awarded', dir: 'asc' })).toEqual([
        'A',
        'B',
        'D',
        'C',
      ]);
    });

    it('sorts by what was paid so far, and never gives a missing figure as 0', async () => {
      await rows('A', 'B', 'C');
      const figures = {
        A: funds({}),
        B: funds({}, '5000000'),
        C: funds({}, '70000000'),
      };
      withFunds(figures);
      const { data } = await list({ q: 'Tab', sort: 'paid' });
      expect(data.map((r) => [r.name, r.paidTotals])).toEqual([
        ['Tab C', { totals: [{ ticker: 'ADA', amount: '70' }] }],
        ['Tab B', { totals: [{ ticker: 'ADA', amount: '5' }] }],
        ['Tab A', { totals: [], missing: ['unpublished'] }],
      ]);
      withFunds(figures);
      expect(await slugs({ sort: 'paid', dir: 'asc' })).toEqual([
        'B',
        'C',
        'A',
      ]);
    });

    it('gives sources, awards and the last date, and sorts undated entities last', async () => {
      await rows('A', 'B', 'C');
      const summaries = (entities: readonly { id: string }[]) =>
        Promise.resolve(
          new Map<string, AwardsSummary>(
            entities.map(({ id }) => [
              id,
              {
                ent_row_a: noAwards,
                ent_row_b: {
                  sources: ['cardano-treasury' as const],
                  count: 2,
                  lastAwardDate: '2025-06-01',
                  unavailable: ['project-catalyst' as const],
                },
                ent_row_c: {
                  sources: ['amaru' as const],
                  count: 1,
                  lastAwardDate: '2026-04-13',
                  unavailable: [],
                },
              }[id],
            ]),
          ),
        );
      readAwards.mockImplementationOnce(summaries);
      const { data } = await list({ q: 'Tab', sort: 'last-award' });
      expect(data.map((r) => [r.name, r.lastAwardDate])).toEqual([
        ['Tab C', '2026-04-13'],
        ['Tab B', '2025-06-01'],
        ['Tab A', null],
      ]);
      expect(data[1]).toMatchObject({
        fundingSources: ['cardano-treasury'],
        awardsCount: 2,
        unavailableSources: ['project-catalyst'],
      });
      expect(data[0]).not.toHaveProperty('unavailableSources');
      readAwards.mockImplementationOnce(summaries);
      expect(await slugs({ sort: 'last-award', dir: 'asc' })).toEqual([
        'B',
        'C',
        'A',
      ]);
    });

    it('still gives the rows, and says so, without Project Catalyst', async () => {
      await rows('A');
      withFunds({ A: funds({ ADA: '5' }, '5000000') });
      readCatalyst.mockResolvedValueOnce(new Map([['ent-row-a', null]]));
      expect((await list({ q: 'Tab' })).data).toMatchObject([
        {
          awardedTotals: {
            totals: [{ ticker: 'ADA', amount: '5' }],
            missing: ['catalyst'],
          },
          paidTotals: {
            totals: [{ ticker: 'ADA', amount: '5' }],
            missing: ['catalyst'],
          },
        },
      ]);
    });

    it('sends the reader of a funding group to its page', async () => {
      const [row] = (await list({ q: 'Intersect' })).data;
      for (const field of [
        'paidTotals',
        'fundingSources',
        'awardsCount',
        'lastAwardDate',
      ])
        expect(row).not.toHaveProperty(field);
      expect(row).toHaveProperty('actionsAdministeredCount');
    });

    it.each(['name', 'awarded', 'paid', 'last-award'])(
      'reads once for a page of any size, sorted by %s',
      async (sort) => {
        await rows(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
        const page = await list({ q: 'Tab', sort, limit: 10, page: 3 });
        expect(page).toMatchObject({
          itemsPerPage: 10,
          totalPages: 3,
          totalItems: 26,
        });
        expect(page.data.map(({ name }) => name)).toEqual(
          [...'UVWXYZ'].map((letter) => `Tab ${letter}`),
        );
        for (const read of [query, readFunds, readAwards])
          expect(read).toHaveBeenCalledOnce();
      },
    );
  });
  it.each(['awarded', 'paid', 'name', 'last-award'])(
    'sorted by %s, reads the awards once',
    async (sort) => {
      await list({ sort });
      expect(readAwards).toHaveBeenCalledOnce();
    },
  );
  it('does not silently replace a failed funds read with an unpublished figure', async () => {
    readFunds.mockResolvedValueOnce(new Map());
    await http().get('/entities').expect(503);
  });
  it.each([
    ['kind', 'unknown'],
    ['profile', 'verified'],
    ['page', '0'],
    ['limit', '101'],
    ['dir', 'down'],
    ['currency', '₳'],
  ])('names invalid %s in a public 400 response', async (field, value) => {
    const response = await http()
      .get('/entities')
      .query({ [field]: value })
      .expect(400);
    expectValidationError(
      response.body as Record<string, unknown>,
      'query',
      field,
    );
    expect(query).not.toHaveBeenCalled();
  });
});
