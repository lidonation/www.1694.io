import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import catalystRows from '../../test/fixtures/catalyst-explorer-2026-12-28.json';
import { actionReads, chainAction } from '../../test/gateway-actions.fake';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import {
  mapBounded,
  type GatewayAction,
  type GatewayActions,
} from '../governance/gateway-actions';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntitySuppliedFigures1796410000000 } from '../migrations/1796410000000-EntitySuppliedFigures';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { IntersectGrantRounds1797001108000 } from '../migrations/1797001108000-IntersectGrantRounds';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { AlphaGrowthPrimeGrants1798376400000 } from '../migrations/1798376400000-AlphaGrowthPrimeGrants';
import { BuilderDaoRounds1798435200000 } from '../migrations/1798435200000-BuilderDaoRounds';
import { MirWithdrawals1798711200000 } from '../migrations/1798711200000-MirWithdrawals';
import { AmaruAgreements1798441200000 } from '../migrations/1798441200000-AmaruAgreements';
import enactedWithdrawals from '../treasury-matches/data/enacted-withdrawals-2026-12-27.fixture.json';
import { upstreamProposalSchema } from '../catalyst/shared/upstream';
import type { CatalystProposalsService } from './catalyst-proposals.service';
import v3 from './data/public-record-2026-12-21-v3.json';
import { hasCatalystProposals } from './catalyst-groups';
import { GROUP_SOURCES } from './entity-awards';
import type { EntityAwards } from './entity-awards.contract';
import { EntityAwardsService } from './entity-awards.service';
import { readEntityFunds } from './entity-funds.service';
import { seedEntityCatalogueWith } from './entity-registry.seed';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

/** The registry and funding rounds as published on 28 December 2026, over a fake chain. */
describe.skipIf(!url)('awards of an entity from every source', () => {
  // Migration specs share one database lock, so they wait for each other.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `entity_awards_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  let actions: GatewayAction[];

  const paid = new Map(
    enactedWithdrawals.map(({ actionId, withdrawals }) => [
      actionId,
      withdrawals,
    ]),
  );
  const treasuryAction = (ref: string, enactedEpoch: number | null = 580) =>
    chainAction(ref, {
      governance_type: 'treasury_withdrawals',
      ratified_epoch: enactedEpoch && enactedEpoch - 1,
      enacted_epoch: enactedEpoch,
    });
  const reads = actionReads(() =>
    Promise.resolve({
      actions,
      updatedAt: '2026-12-28T10:00:00.000Z',
      epoch: 700,
    }),
  );
  const gateway = {
    ...reads,
    byIds: vi.fn(reads.byIds),
    point: () =>
      Promise.resolve({ updatedAt: '2026-12-28T10:00:00.000Z', epoch: 700 }),
    anchor: (action: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Action ${action.cert_index}` } },
      }),
    withdrawals: (action: GatewayAction) =>
      Promise.resolve(paid.get(`${action.tx_hash}#${action.cert_index}`) ?? []),
    epochBounds: () =>
      Promise.resolve(
        new Map([
          [
            580,
            {
              start: '2026-01-15T21:44:51.000Z',
              end: '2026-01-20T21:44:51.000Z',
            },
          ],
        ]),
      ),
  };
  const catalyst = { readRows: vi.fn(), known: vi.fn() };
  const awardsService = (database: Pick<DataSource, 'query'> = db) =>
    new EntityAwardsService(
      database as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      { getChainEpoch: () => Promise.resolve(701) } as never,
      gateway as unknown as GatewayActions,
      catalyst as unknown as CatalystProposalsService,
    );
  const read = async (slug: string) => {
    const result = await awardsService().read(slug);
    if (!('kind' in result) || result.kind !== 'awards')
      throw new Error(`${slug} has no list of awards`);
    return result;
  };
  const from = (
    { awards }: Extract<EntityAwards, { kind: 'awards' }>,
    source: string,
  ) => awards.filter((award) => award.source === source);

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      migrations: [
        FundingGroups1796175000000,
        CycleProposalLists1796202000000,
        BudgetCycleSnapshots1796217000000,
        FundingDirectoryIdentity1796389800000,
        EntityRegistry1796400000000,
        EntitySuppliedFigures1796410000000,
        EntityProfileProvenance1796412000000,
        BudgetCloseFromGateway1796425500000,
        EntityMerges1796425500000,
        EntityTieRoles1797001008000,
        BudgetUpstreamStorage1797001009000,
        BudgetUpstreamVoterSync1797001010000,
        BudgetUpstreamFreeze1797001012000,
        IntersectGrantRounds1797001108000,
        EntityDRepLinks1798200838000,
      ],
    }).initialize();
    await db.runMigrations();
    await db.transaction((tx) => seedEntityCatalogueWith(tx, v3));
    for (const migration of [
      new AlphaGrowthPrimeGrants1798376400000(),
      new BuilderDaoRounds1798435200000(),
      new AmaruAgreements1798441200000(),
    ])
      await db.transaction((tx) => migration.up(tx.queryRunner));
    // Budget proposals that no round stores are in the synced copy of Intersect's budget process.
    await db.query(`
      INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,last_success_at)
        SELECT group_slug,slug,'fixture',now() FROM funding_cycles WHERE group_slug='intersect' ORDER BY position LIMIT 1;
      INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
        SELECT DISTINCT s.group_slug,s.cycle_slug,p.proposal_id,'{"ballot":{"title":"Budget proposal"}}'::jsonb,now()
        FROM entity_proposals p JOIN budget_upstream_source s ON s.group_slug=p.proposal_source
        WHERE p.proposal_id ~ '^[a-f0-9]{24}$'`);
    await createTreasuryTables(db);
    await loadTreasuryLedger(db);
  });
  beforeEach(() => {
    actions = [...paid.keys()].map((ref) => treasuryAction(ref));
    catalyst.readRows.mockImplementation((slug: keyof typeof catalystRows) =>
      Promise.resolve({
        rows: (catalystRows[slug] ?? []).map((row) =>
          upstreamProposalSchema.parse(row),
        ),
        readAt: '2026-12-28T12:00:00.000Z',
      }),
    );
    catalyst.known.mockImplementation(async (slugs: string[]) => {
      const linked = slugs.filter(hasCatalystProposals);
      const rows = await Promise.all(
        linked.map((slug) => catalyst.readRows(slug) as Promise<unknown>),
      );
      return new Map(linked.map((slug, i) => [slug, rows[i]]));
    });
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('TxPipe: eight withdrawals, one AlphaGrowth grant and 30 Catalyst awards', async () => {
    const result = await read('txpipe');
    expect(result.sources).toEqual([
      {
        source: 'cardano-treasury',
        availability: 'read',
        readAt: '2026-12-28T10:00:00.000Z',
        awards: 8,
        totals: [{ meaning: 'withdrawn', currency: 'ADA', value: '4509792' }],
        notPublished: 0,
        shared: 0,
      },
      {
        source: 'alphagrowth',
        availability: 'read',
        readAt: '2026-12-27',
        awards: 1,
        totals: [],
        notPublished: 1,
        shared: 0,
      },
      expect.objectContaining({ source: 'project-catalyst', awards: 30 }),
    ]);
    // Each withdrawal is tied to TxPipe twice: as an action and as the budget proposal behind it.
    const withdrawals = from(result, 'cardano-treasury');
    expect(new Set(withdrawals.map(({ id }) => id)).size).toBe(8);
    expect(withdrawals[0]).toMatchObject({
      round: { page: { group: 'intersect' } },
      record: { kind: 'governance-action' },
      status: 'enacted',
      date: '2026-01-15',
      amount: { availability: 'published', meaning: 'withdrawn' },
      shared: false,
    });
    const reached = (suffix: string) =>
      withdrawals.find(({ id }) => id.endsWith(suffix))?.reached;
    expect(reached('0ccf#9')).toEqual([{ currency: 'ADA', value: '408750' }]);
    // One project pays for this withdrawal and two others, so no part of it is this one's.
    expect(reached('833e#4')).toBeUndefined();
    // Dated awards come first.
    expect(result.awards.slice(0, 8)).toEqual(withdrawals);
    expect(from(result, 'alphagrowth')[0]).toMatchObject({
      record: { kind: 'proposal' },
      date: null,
      amount: { availability: 'not published', meaning: 'awarded' },
    });
  });

  it('Sundae Labs: seven Amaru awards, two grants and 13 Catalyst awards', async () => {
    const { awards, sources } = await read('sundaeswap-labs');
    expect(sources).toMatchObject([
      {
        source: 'intersect-grants',
        awards: 1,
        totals: [{ meaning: 'awarded', currency: 'ADA', value: '70000' }],
      },
      { source: 'alphagrowth', awards: 1, totals: [], notPublished: 1 },
      {
        source: 'amaru',
        awards: 7,
        totals: [{ meaning: 'paid', currency: 'USDM', value: '791390.75' }],
      },
      // 11 in its Catalyst Explorer group and two linked one by one.
      {
        source: 'project-catalyst',
        awards: 13,
        totals: [
          { meaning: 'received', currency: 'ADA', value: '2857400' },
          { meaning: 'awarded', currency: 'ADA', value: '3253000' },
        ],
      },
    ]);
    expect(
      awards.find(({ id }) => id === 'amaru-2025-phase-2-validations'),
    ).toMatchObject({ status: 'paid', date: '2026-04-13' });
  });

  it('Wachsman: two unfunded proposals are no award', async () => {
    await expect(read('wachsman')).resolves.toEqual({
      kind: 'awards',
      awards: [],
      sources: [],
    });
  });

  it('lists a paid Builder DAO request, and no request that was turned down', async () => {
    const { awards } = await read('anvil');
    expect(
      awards.filter((a) => a.source === 'cardano-builder-dao'),
    ).toMatchObject([
      {
        id: 'cbdao-r2-anvil',
        round: {
          label: 'Round 2',
          page: { group: 'cardano-builder-dao', cycle: 'round-2' },
        },
        status: 'paid',
        date: '2026-03-18',
        amount: { meaning: 'paid', currency: 'ADA', value: '401853' },
      },
      { id: 'cbdao-r1-anvil', date: '2025-09-29' },
    ]);
    const unpaid = await db.query<{ slug: string; id: string }[]>(
      `SELECT e.slug,p.proposal_id AS id FROM entity_proposals p JOIN entities e ON e.id=p.entity_id
       JOIN funding_cycles c ON c.group_slug=p.proposal_source
       CROSS JOIN LATERAL jsonb_array_elements(c.record->'proposalList'->'rows') r
       WHERE r->>'id'=p.proposal_id AND r->'memberRequest'->>'outcome'<>'paid'`,
    );
    expect(unpaid.length).toBeGreaterThan(0);
    const listed = await read(unpaid[0].slug);
    expect(listed.awards.map(({ id }) => id)).not.toContain(unpaid[0].id);
  });

  it('counts a withdrawal known only through its budget proposal, once enacted', async () => {
    const midgard =
      '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#0';
    const ids = async () =>
      from(await read('anastasia-labs'), 'cardano-treasury').map((a) => a.id);
    expect(await ids()).toContain(midgard);
    actions = actions.map((action) =>
      `${action.tx_hash}#${action.cert_index}` === midgard
        ? treasuryAction(midgard, null)
        : action,
    );
    expect(await ids()).not.toContain(midgard);
  });

  it('leaves out a withdrawal the entity only administers', async () => {
    const [{ actionId }] = enactedWithdrawals;
    await db.query(
      `INSERT INTO entities(id,slug,kind) VALUES('ent_admin','admin-only','company');
       INSERT INTO entity_slugs(slug,entity_id) VALUES('admin-only','ent_admin')`,
    );
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
       VALUES('ent_admin','mainnet',$1,'public_record','2026-12-28','Fixture','administrator')`,
      [actionId],
    );
    expect((await read('admin-only')).sources).toEqual([]);
  });

  it('marks a withdrawal two entities received and keeps it out of the total', async () => {
    // OpShin's project, which the chain says was paid in full.
    const { actionId } = enactedWithdrawals.find(({ actionId }) =>
      actionId.endsWith('833e#33'),
    );
    expect(from(await read('opshin'), 'cardano-treasury')).toMatchObject([
      { shared: false, reached: [{ currency: 'ADA', value: '199911' }] },
    ]);
    await db.query(
      `INSERT INTO entities(id,slug,kind) VALUES('ent_half_a','half-a','company'),('ent_half_b','half-b','company');
       INSERT INTO entity_slugs(slug,entity_id) VALUES('half-a','ent_half_a'),('half-b','ent_half_b')`,
    );
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
       SELECT id,'mainnet',$1,'public_record','2026-12-28','Fixture' FROM unnest(ARRAY['ent_half_a','ent_half_b']) id`,
      [actionId],
    );
    const { awards, sources } = await read('half-a');
    expect(awards).toMatchObject([{ id: actionId, shared: true }]);
    // What was paid cannot be split between them, so it is nobody's own figure.
    expect(awards[0]).not.toHaveProperty('reached');
    expect(sources).toMatchObject([{ awards: 1, shared: 1, totals: [] }]);
  });

  it.each([
    ['Catalyst Explorer', 'project-catalyst'],
    ['the chain', 'cardano-treasury'],
  ])('with %s down, the others still answer', async (_, down) => {
    const failure = () => Promise.reject(new Error('down'));
    if (down === 'project-catalyst')
      catalyst.readRows.mockImplementationOnce(failure);
    else gateway.byIds.mockImplementationOnce(failure);
    const { sources } = await read('txpipe');
    expect(sources).toHaveLength(3);
    expect(
      sources.flatMap((s) =>
        s.availability === 'unavailable' ? [s.source] : [],
      ),
    ).toEqual([down]);
  });

  it('names a source whose record is broken instead of hiding the award', async () => {
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
       VALUES('ent_wachsman','mainnet','alphagrowth','no-such-grant','public_record','2026-12-28','Fixture')`,
    );
    await expect(read('wachsman')).resolves.toMatchObject({
      sources: [{ source: 'alphagrowth', availability: 'unavailable' }],
    });
    await db.query(
      `DELETE FROM entity_proposals WHERE proposal_id='no-such-grant'`,
    );
  });

  it('warns about a tie to a group no source stands for', async () => {
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
       VALUES('ent_wachsman','mainnet','Intersect','typed-by-hand','lido_nation','2026-12-28','Fixture')`,
    );
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    try {
      await read('wachsman');
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        'Awards of wachsman leave out ties to unknown groups: Intersect',
      );
    } finally {
      warn.mockRestore();
      await db.query(
        `DELETE FROM entity_proposals WHERE proposal_id='typed-by-hand'`,
      );
    }
  });

  it('knows the source of every group that entities are tied to', async () => {
    const groups = await db.query<{ source: string }[]>(
      'SELECT DISTINCT proposal_source AS source FROM entity_proposals',
    );
    expect(groups.map(({ source }) => source).sort()).toEqual(
      Object.keys(GROUP_SOURCES).sort(),
    );
  });

  describe('summaries for the directory', () => {
    const entities = (where = 'true') =>
      db.query<{ id: string; slug: string }[]>(
        `SELECT id,slug FROM entities e WHERE ${where}
           AND NOT EXISTS (SELECT 1 FROM entity_groups g WHERE g.entity_id=e.id) ORDER BY slug`,
      );
    const summary = async (slug: string, service = awardsService()) => {
      const [entity] = await entities(`slug='${slug}'`);
      return (await service.summaries([entity])).get(entity.id);
    };

    it('says the same as the own list of awards of every entity', async () => {
      const all = await entities();
      expect(all.length).toBeGreaterThan(50);
      const summaries = await awardsService().summaries(all);
      const lists = await mapBounded(all, ({ slug }) => read(slug));
      const named = ({ sources }: (typeof lists)[number], state: string) =>
        sources.flatMap(({ source, availability }) =>
          availability === state ? [source] : [],
        );
      expect(all.map(({ id, slug }) => [slug, summaries.get(id)])).toEqual(
        all.map(({ slug }, i) => [
          slug,
          {
            sources: named(lists[i], 'read'),
            count: lists[i].awards.length,
            lastAwardDate: lists[i].awards[0]?.date ?? null,
            unavailable: named(lists[i], 'unavailable'),
          },
        ]),
      );
    });

    it('has the same totals for every entity after the MIR withdrawals are added (#935)', async () => {
      const all = await entities();
      const totals = async () => ({
        awards: await mapBounded(all, ({ slug }) => read(slug)),
        funds: await readEntityFunds(
          db,
          gateway as never,
          all.map(({ id }) => id),
          'mainnet',
          700,
        ),
      });
      const before = await totals();
      expect(before.funds.size).toBe(all.length);
      const migration = new MirWithdrawals1798711200000();
      await db.transaction((tx) => migration.up(tx.queryRunner));
      try {
        expect(await totals()).toEqual(before);
        const ties = await db.query<unknown[]>(
          `SELECT 1 FROM entity_proposals WHERE proposal_source='mir-withdrawals'
           UNION ALL SELECT 1 FROM entity_groups WHERE group_slug='mir-withdrawals'`,
        );
        expect(ties).toEqual([]);
      } finally {
        await db.transaction((tx) => migration.down(tx.queryRunner));
      }
    });

    it('gives no date when only undated awards are known', async () => {
      await db.query(
        `INSERT INTO entities(id,slug,kind) VALUES('ent_undated','undated','company');
         INSERT INTO entity_slugs(slug,entity_id) VALUES('undated','ent_undated');
         INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
           SELECT 'ent_undated',network,proposal_source,proposal_id,basis,recorded_on,evidence FROM entity_proposals
           WHERE proposal_source='alphagrowth' ORDER BY proposal_id LIMIT 1`,
      );
      await expect(summary('undated')).resolves.toEqual({
        sources: ['alphagrowth'],
        count: 1,
        lastAwardDate: null,
        unavailable: [],
      });
    });

    it('reads as much for one entity as for all of them', async () => {
      const all = await entities();
      const calls = async (of: typeof all) => {
        const query = vi.fn((sql: string, args?: unknown[]) =>
          db.query<unknown>(sql, args),
        );
        gateway.byIds.mockClear();
        catalyst.known.mockClear();
        await awardsService({ query } as never).summaries(of);
        return [query, gateway.byIds, catalyst.known].map(
          (mock) => mock.mock.calls.length,
        );
      };
      const one = await calls(all.filter(({ slug }) => slug === 'txpipe'));
      expect(await calls(all)).toEqual(one);
    });

    it('does not ask the chain again for a withdrawal it knows is enacted', async () => {
      const service = awardsService();
      const first = await summary('txpipe', service);
      gateway.byIds.mockClear();
      expect(await summary('txpipe', service)).toEqual(first);
      expect(gateway.byIds).not.toHaveBeenCalled();
    });

    it.each([
      ['Catalyst Explorer', 'project-catalyst'],
      ['the chain', 'cardano-treasury'],
    ])('with %s down, names it and gives the rest', async (_, down) => {
      if (down === 'project-catalyst')
        catalyst.known.mockResolvedValueOnce(new Map([['txpipe', null]]));
      else gateway.byIds.mockRejectedValueOnce(new Error('down'));
      const result = await summary('txpipe');
      expect(result.unavailable).toEqual([down]);
      expect(result.sources).toHaveLength(2);
      expect(result.sources).not.toContain(down);
      expect(result.count).toBeGreaterThan(0);
    });

    it('names the treasury when the chain cannot say on which day it paid', async () => {
      vi.spyOn(gateway, 'epochBounds').mockResolvedValueOnce(new Map());
      await expect(summary('txpipe')).resolves.toMatchObject({
        unavailable: ['cardano-treasury'],
        lastAwardDate: null,
      });
    });

    it('names the treasury when an action it must look up again cannot be read', async () => {
      const midgard =
        '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#0';
      actions = [treasuryAction(midgard, null)];
      const service = awardsService();
      const tied = [{ id: 'ent_pending', slug: 'pending' }];
      await db.query(
        `INSERT INTO entities(id,slug,kind) VALUES('ent_pending','pending','company');
         INSERT INTO entity_slugs(slug,entity_id) VALUES('pending','ent_pending')`,
      );
      await db.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
         VALUES('ent_pending','mainnet',$1,'public_record','2026-12-28','Fixture')`,
        [midgard],
      );
      const pending = async () =>
        (await service.summaries(tied)).get('ent_pending');
      const now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
      try {
        expect(await pending()).toMatchObject({ count: 0, unavailable: [] });
        gateway.byIds.mockRejectedValueOnce(new Error('down'));
        clock.mockReturnValue(now + 5 * 60_000);
        expect(await pending()).toMatchObject({
          count: 0,
          unavailable: ['cardano-treasury'],
        });
        actions = [treasuryAction(midgard)];
        expect(await pending()).toMatchObject({
          count: 1,
          lastAwardDate: '2026-01-15',
          unavailable: [],
        });
      } finally {
        clock.mockRestore();
      }
    });

    it('says which withdrawal the chain does not have', async () => {
      actions = [];
      const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      try {
        await expect(summary('opshin')).resolves.toMatchObject({
          unavailable: ['cardano-treasury'],
        });
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(
            /opshin: the chain does not have [a-f0-9]{64}#/,
          ),
        );
      } finally {
        warn.mockRestore();
      }
    });

    it('keeps the broken record of one entity away from the others', async () => {
      await db.query(
        `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
         VALUES('ent_wachsman','mainnet','alphagrowth','no-such-grant','public_record','2026-12-28','Fixture'),
           ('ent_wachsman','mainnet','amaru','no-such-agreement','public_record','2026-12-28','Fixture')`,
      );
      const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      try {
        const summaries = await awardsService().summaries(
          await entities(`slug IN ('wachsman','txpipe')`),
        );
        expect(summaries.get('ent_wachsman')).toEqual({
          sources: [],
          count: 0,
          lastAwardDate: null,
          unavailable: ['alphagrowth', 'amaru'],
        });
        expect(summaries.get('ent_txpipe').unavailable).toEqual([]);
        // One line for the page, not one for each row.
        expect(warn).toHaveBeenCalledOnce();
      } finally {
        warn.mockRestore();
        await db.query(
          `DELETE FROM entity_proposals WHERE proposal_id LIKE 'no-such-%'`,
        );
      }
    });
  });

  it('sends a funding group to its page and an old address on', async () => {
    const service = new EntityAwardsService(
      db,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(service.read('intersect')).resolves.toEqual({
      kind: 'on group page',
      groups: ['intersect'],
    });
    await db.query(
      `INSERT INTO entity_slugs(slug,entity_id) VALUES('old-txpipe','ent_txpipe')`,
    );
    await expect(service.read('old-txpipe')).resolves.toEqual({
      slug: 'txpipe',
      redirected: true,
    });
    await expect(service.read('nobody')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
