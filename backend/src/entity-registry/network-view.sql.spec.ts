import 'reflect-metadata';
import { gzipSync } from 'node:zlib';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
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
import { chainAction } from '../../test/gateway-actions.fake';
import { mapBounded, type GatewayActions } from '../governance/gateway-actions';
import { EntityPeople1798711300000 } from '../migrations/1798711300000-EntityPeople';
import { EntityRelationships1798711200000 } from '../migrations/1798711200000-EntityRelationships';
import { catalystFunding } from './catalyst-proposals.contract';
import type { CatalystProposalsService } from './catalyst-proposals.service';
import type { AwardSource } from './entity-awards.contract';
import {
  awardsRegistry,
  fakeCatalyst,
  fakeChain,
  treasuryAction,
} from './entity-awards.fixture';
import { EntityAwardsService, type AwardReads } from './entity-awards.service';
import {
  readEntityFunds,
  type EntityFundsService,
} from './entity-funds.service';
import { mergeNetwork } from './entity-network.fixture';
import { removePerson, seedPeople } from './entity-people.seed';
import { awardedTotals } from './entity-totals';
import type {
  AdministeredLink,
  EntityNode,
  FunderNode,
  NetworkView,
  ReceivedLink,
} from './network-view.contract';
import { NetworkViewService } from './network-view.service';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

const sourced = {
  basis: 'public_record',
  recordedOn: '2026-12-31',
  evidence: 'Named with a private note at https://example.test/team.',
};
/** The note stays in the database. */
const source = {
  basis: 'public_record',
  recordedOn: '2026-12-31',
  urls: ['https://example.test/team'],
};
const personId = (n: number) => `per_${n.toString(16).padStart(16, '0')}`;

describe.skipIf(!url)('the network of every entity', () => {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  let db: DataSource;
  let destroy: () => Promise<void>;
  let otherActions: string[];
  const invented: string[] = [];
  const chain = fakeChain();
  const { gateway } = chain;
  const catalyst = fakeCatalyst();

  const awardsService = (database: Pick<DataSource, 'query'> = db) =>
    new EntityAwardsService(
      database as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      { getChainEpoch: () => Promise.resolve(701) } as never,
      gateway as unknown as GatewayActions,
      catalyst as unknown as CatalystProposalsService,
    );
  const savedProposals = (slugs: string[]) =>
    catalyst.known(slugs) as ReturnType<CatalystProposalsService['known']>;
  const service = (database: Pick<DataSource, 'query'> = db) =>
    new NetworkViewService(
      database as DataSource,
      awardsService(database),
      {
        read: (ids: string[]) =>
          readEntityFunds(database, gateway as never, ids, 'mainnet', 701),
      } as unknown as EntityFundsService,
      {
        funding: async (slugs: string[]) =>
          new Map(
            [...(await savedProposals(slugs))].map(([slug, saved]) => [
              slug,
              saved && { ...catalystFunding(saved.rows), readAt: saved.readAt },
            ]),
          ),
      } as unknown as CatalystProposalsService,
    );

  const funder = ({ nodes }: NetworkView, source: AwardSource) =>
    nodes.find((n): n is FunderNode => n.id === `funder:${source}`);
  const entity = ({ nodes }: NetworkView, slug: string) =>
    nodes.find((n): n is EntityNode => n.id === `entity:${slug}`);
  const received = ({ links }: NetworkView, to: string) =>
    links.filter(
      (l): l is ReceivedLink => l.kind === 'received' && l.to === to,
    );
  const administered = ({ links }: NetworkView, to: string) =>
    links.filter(
      (l): l is AdministeredLink => l.kind === 'administered' && l.to === to,
    );
  const addEntity = (slug: string, kind = 'company') =>
    db.query(
      `WITH added AS (INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)),
         address AS (INSERT INTO entity_slugs(slug,entity_id) VALUES($2,$1)),
         record AS (INSERT INTO entity_records(entity_id,change,author,recorded_at) VALUES($1,'Built from the public record','Public record','2026-12-28'))
       INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
         VALUES($1,'name',to_jsonb($2::text),'public_record','2026-12-28','Fixture')`,
      [`ent_${slug.replaceAll('-', '_')}`, slug, kind],
    );
  const tie = (entityId: string, ref: string, role: string) =>
    db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
       VALUES($1,'mainnet',$2,'public_record','2026-12-28','Fixture',$3)`,
      [entityId, ref, role],
    );

  /** New enacted withdrawals, which no entity is tied to yet. */
  const enact = (count: number) => {
    const refs = Array.from(
      { length: count },
      (_, i) => `${(invented.length + i).toString(16).padStart(64, 'f')}#0`,
    );
    invented.push(...refs);
    chain.actions.push(...refs.map((ref) => treasuryAction(ref)));
    return refs;
  };

  beforeAll(async () => {
    ({ db, destroy } = await awardsRegistry(url));
    for (const migration of [
      new EntityRelationships1798711200000(),
      new EntityPeople1798711300000(),
    ])
      await db.transaction((tx) => migration.up(tx.queryRunner));
    chain.reset();
    const known = new Set(
      chain.actions.map((a) => `${a.tx_hash}#${a.cert_index}`),
    );
    const tied = await db.query<{ ref: string }[]>(
      'SELECT DISTINCT action_ref AS ref FROM entity_governance_actions',
    );
    otherActions = tied.map(({ ref }) => ref).filter((ref) => !known.has(ref));
  });
  beforeEach(() => {
    chain.reset();
    chain.actions.push(
      ...otherActions.map((ref) => chainAction(ref)),
      ...invented.map((ref) => treasuryAction(ref)),
    );
    catalyst.reset();
  });
  afterAll(() => destroy?.());

  it('joins only nodes in the reply, with one line of each kind between two of them', async () => {
    const { nodes, links, sources } = await service().read();
    const ids = nodes.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith('entity:')).length).toBeGreaterThan(
      50,
    );
    expect(links.length).toBeGreaterThan(50);
    expect(
      links.filter(({ from, to }) => !ids.includes(from) || !ids.includes(to)),
    ).toEqual([]);
    const lines = links.map(({ kind, from, to }) => `${kind} ${from} ${to}`);
    expect(new Set(lines).size).toBe(lines.length);
    expect(
      sources.map(({ source, availability }) => [source, availability]),
    ).toEqual([
      ['cardano-treasury', 'read'],
      ['intersect-grants', 'read'],
      ['alphagrowth', 'read'],
      ['cardano-builder-dao', 'read'],
      ['amaru', 'read'],
      ['project-catalyst', 'read'],
    ]);
    expect(sources[0].readAt).toBe('2026-12-28T10:00:00.000Z');
    expect(sources[2].readAt).toBe('2026-12-27');
  });

  it('gives every entity the totals of its own list of awards and of its card', async () => {
    const view = await service().read();
    const own = awardsService();
    const entities = await db.query<{ id: string; slug: string }[]>(
      `SELECT id,slug FROM entities e WHERE NOT EXISTS (SELECT 1 FROM entity_groups g WHERE g.entity_id=e.id)`,
    );
    const lists = await mapBounded(entities, ({ slug }) => own.read(slug));
    const funds = await readEntityFunds(
      db,
      gateway as never,
      entities.map(({ id }) => id),
      'mainnet',
      701,
    );
    const saved = await savedProposals(entities.map(({ slug }) => slug));
    for (const [i, { id, slug }] of entities.entries()) {
      const list = lists[i];
      if (!('sources' in list)) throw new Error(`${slug} has no list`);
      expect(
        received(view, `entity:${slug}`).map(
          ({ source, awards, totals, notPublished, shared, lastDate }) => ({
            source,
            awards,
            totals,
            notPublished,
            shared: shared && !shared.inTotals ? shared.awards : 0,
            lastDate,
          }),
        ),
        slug,
      ).toEqual(
        list.sources.map((s) => {
          if (s.availability !== 'read')
            throw new Error(`${slug}: ${s.source}`);
          return {
            source: s.source,
            awards: s.awards,
            totals: s.totals,
            notPublished: s.notPublished,
            shared: s.shared,
            lastDate:
              list.awards
                .filter(({ source }) => source === s.source)
                .map(({ date }) => date)
                .filter((date) => date !== null)
                .sort()
                .at(-1) ?? null,
          };
        }),
      );
      const rows = saved.get(slug)?.rows;
      const card = awardedTotals(funds.get(id), rows && catalystFunding(rows));
      expect(entity(view, slug).awardedTotals, slug).toEqual(card);
    }
  });

  it('keeps ada and USDM apart, and the dates of each source', async () => {
    const view = await service().read();
    expect(entity(view, 'sundaeswap-labs').awardedTotals.totals).toEqual([
      { ticker: 'ADA', amount: '3323000' },
      { ticker: 'USDM', amount: '791390.75' },
    ]);
    const amaru = received(view, 'entity:sundaeswap-labs').find(
      ({ source }) => source === 'amaru',
    );
    expect(amaru).toMatchObject({
      from: 'funder:amaru',
      awards: 7,
      totals: [{ meaning: 'paid', currency: 'USDM', value: '791390.75' }],
      undated: 0,
    });
    expect(amaru.firstDate < amaru.lastDate).toBe(true);
    expect(
      received(view, 'entity:sundaeswap-labs').find(
        ({ source }) => source === 'alphagrowth',
      ),
    ).toMatchObject({ undated: 1, firstDate: null, lastDate: null });
  });

  it('marks an award that two entities received and keeps it out of both totals', async () => {
    const [ref] = enact(1);
    await addEntity('half-a');
    await addEntity('half-b');
    await tie('ent_half_a', ref, 'recipient');
    await tie('ent_half_b', ref, 'recipient');
    const before = await service().read();
    for (const slug of ['half-a', 'half-b']) {
      expect(received(before, `entity:${slug}`)).toMatchObject([
        { awards: 1, totals: [], shared: { awards: 1, inTotals: false } },
      ]);
      expect(entity(before, slug).awardedTotals).toEqual({
        totals: [],
        missing: ['shared'],
      });
    }
    const treasury = before.links.filter(
      (l) => l.kind === 'received' && l.source === 'cardano-treasury',
    ) as ReceivedLink[];
    const lines = treasury.reduce((sum, { awards }) => sum + awards, 0);
    expect(funder(before, 'cardano-treasury').awards).toBeLessThan(lines);
  });

  it('marks a Catalyst proposal of two companies on both, in full, and counts it once for the funder', async () => {
    const [proposal] = (
      (await catalyst.readRows('txpipe')) as { rows: { id: string }[] }
    ).rows;
    catalyst.known.mockResolvedValue(
      new Map(
        ['txpipe', 'anastasia-labs'].map((slug) => [
          slug,
          {
            rows: [
              {
                ...proposal,
                funding_status: 'funded',
                currency: 'ADA',
                amount_requested: 100,
                amount_received: 40,
              },
            ],
            readAt: '2026-12-28T12:00:00.000Z',
          },
        ]),
      ),
    );
    const view = await service().read();
    for (const slug of ['txpipe', 'anastasia-labs'])
      expect(
        received(view, `entity:${slug}`).find(
          ({ source }) => source === 'project-catalyst',
        ),
      ).toMatchObject({
        awards: 1,
        totals: [
          { meaning: 'received', currency: 'ADA', value: '40' },
          { meaning: 'awarded', currency: 'ADA', value: '100' },
        ],
        shared: { awards: 1, inTotals: true },
      });
    expect(funder(view, 'project-catalyst')).toMatchObject({
      awards: 1,
      totals: [
        { meaning: 'received', currency: 'ADA', value: '40' },
        { meaning: 'awarded', currency: 'ADA', value: '100' },
      ],
      undated: 1,
    });
  });

  it('draws an organisation that is a funding source once, with what it received apart from what it runs', async () => {
    const [got, ran, open] = enact(3);
    chain.actions = chain.actions.map((action) =>
      `${action.tx_hash}#${action.cert_index}` === open
        ? treasuryAction(open, null)
        : action,
    );
    const before = await service().read();
    const counts = (view: NetworkView) => [
      received(view, 'funder:intersect-grants').find(
        ({ source }) => source === 'cardano-treasury',
      )?.awards ?? 0,
      administered(view, 'funder:intersect-grants')[0]?.awards ?? 0,
    ];
    await tie('ent_intersect', got, 'recipient');
    await tie('ent_intersect', ran, 'administrator');
    // Not enacted, so nothing was awarded yet.
    await tie('ent_intersect', open, 'administrator');
    const view = await service().read();
    expect(entity(view, 'intersect')).toBeUndefined();
    expect(funder(view, 'intersect-grants').entity).toMatchObject({
      slug: 'intersect',
    });
    const [receivedBefore, administeredBefore] = counts(before);
    expect(counts(view)).toEqual([receivedBefore + 1, administeredBefore + 1]);
    const [line] = administered(view, 'funder:intersect-grants');
    expect(line).toMatchObject({
      from: 'funder:cardano-treasury',
      firstDate: '2026-01-15',
      undated: 0,
    });
    expect(line).not.toHaveProperty('totals');
  });

  it.each<[string, AwardSource]>([
    ['the chain', 'cardano-treasury'],
    ['the saved Catalyst copy', 'project-catalyst'],
  ])('with %s down, names it and gives the rest', async (_, down) => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const failure = () => Promise.reject(new Error('down'));
    if (down === 'project-catalyst') catalyst.known.mockImplementation(failure);
    else gateway.byIds.mockImplementation(failure);
    try {
      const view = await service().read();
      expect(view.sources.filter((s) => s.availability !== 'read')).toEqual([
        { source: down, availability: 'unavailable', readAt: null },
      ]);
      expect(funder(view, down).awards).toBeNull();
      const txpipe = received(view, 'entity:txpipe').map((l) => l.source);
      expect(txpipe).toHaveLength(2);
      expect(txpipe).not.toContain(down);
      expect(entity(view, 'txpipe').unavailable).toEqual([down]);
      // A line for the reply, not one for each entity.
      expect(warn.mock.calls.length).toBeLessThan(5);
    } finally {
      warn.mockRestore();
      gateway.byIds.mockReset();
    }
  });

  it('says that a source is incomplete when one entity could not be read', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const saved = catalyst.known.getMockImplementation();
    catalyst.known.mockImplementation(
      async (slugs: string[]) =>
        new Map<string, unknown>([
          ...((await saved(slugs)) as Map<string, unknown>),
          ['txpipe', null],
        ]),
    );
    const view = await service().read();
    warn.mockRestore();
    expect(view.sources.at(-1)).toMatchObject({ availability: 'incomplete' });
    expect(entity(view, 'txpipe').unavailable).toEqual(['project-catalyst']);
    expect(entity(view, 'anvil')).not.toHaveProperty('unavailable');
  });

  it('keeps the treasury awards of the other entities when one withdrawal cannot be read', async () => {
    const [ref] = enact(1);
    await addEntity('unreadable');
    await tie('ent_unreadable', ref, 'recipient');
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const read = gateway.withdrawals;
    const withdrawals = vi
      .spyOn(gateway, 'withdrawals')
      .mockImplementation((action) =>
        `${action.tx_hash}#${action.cert_index}` === ref
          ? Promise.reject(new Error('timed out'))
          : read(action),
      );
    try {
      const view = await service().read();
      expect(view.sources[0]).toMatchObject({ availability: 'incomplete' });
      expect(entity(view, 'unreadable').unavailable).toEqual([
        'cardano-treasury',
      ]);
      expect(entity(view, 'txpipe')).not.toHaveProperty('unavailable');
      expect(received(view, 'entity:txpipe')[0].source).toBe(
        'cardano-treasury',
      );
    } finally {
      withdrawals.mockRestore();
      warn.mockRestore();
    }
  });

  it('logs an administered withdrawal that the chain does not have', async () => {
    const [ref] = enact(1);
    await addEntity('runs-unknown');
    await tie('ent_runs_unknown', ref, 'administrator');
    chain.actions = chain.actions.filter(
      (action) => `${action.tx_hash}#${action.cert_index}` !== ref,
    );
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    try {
      const view = await service().read();
      expect(entity(view, 'runs-unknown').unavailable).toEqual([
        'cardano-treasury',
      ]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(ref));
    } finally {
      warn.mockRestore();
    }
  });

  it('reads as often for two entities as for all of them', async () => {
    const all = await db.query<{ id: string; slug: string }[]>(
      'SELECT id,slug FROM entities ORDER BY slug',
    );
    const calls = async (of: typeof all) => {
      const query = vi.fn((sql: string, args?: unknown[]) =>
        db.query<unknown>(sql, args),
      );
      gateway.byIds.mockClear();
      catalyst.known.mockClear();
      await awardsService({ query } as never).ofMany(of);
      return [query, gateway.byIds, catalyst.known].map(
        (mock) => mock.mock.calls.length,
      );
    };
    expect(all.length).toBeGreaterThan(50);
    expect(await calls(all)).toEqual(
      await calls(
        all.filter(({ slug }) => ['txpipe', 'intersect'].includes(slug)),
      ),
    );
  });

  describe('kept figures', () => {
    const minute = 60_000;
    const setup = async () => {
      let now = 1_800_000_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const network = service();
      await network.read();
      gateway.byIds.mockClear();
      return {
        network,
        wait: (ms: number) => (now += ms),
        /** The read behind an answer has ended, so that it cannot run into the next test. */
        settled: () =>
          vi.waitFor(() => expect(network['reading']).toBeNull(), 20_000),
      };
    };
    afterEach(() => {
      vi.restoreAllMocks();
      gateway.byIds.mockReset();
    });

    it('answers from them for five minutes, and then reads them again behind the answer', async () => {
      const { network, wait, settled } = await setup();
      wait(5 * minute - 1);
      await network.read();
      expect(gateway.byIds).not.toHaveBeenCalled();
      wait(1);
      await network.read();
      await settled();
      expect(gateway.byIds).toHaveBeenCalled();
    });

    it('waits for new ones after an hour', async () => {
      const { network, wait } = await setup();
      chain.actions = [];
      vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      wait(60 * minute);
      const view = await network.read();
      expect(view.sources[0].availability).toBe('unavailable');
    });

    it('tries a source that was down again after a minute', async () => {
      vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      gateway.byIds.mockRejectedValue(new Error('down'));
      const { network, wait, settled } = await setup();
      gateway.byIds.mockReset();
      wait(minute);
      await network.read();
      await settled();
      expect((await network.read()).sources[0].availability).toBe('read');
    });

    it('reads once for requests that arrive together', async () => {
      const network = service();
      const [first] = await Promise.all([network.read(), network.read()]);
      const calls = gateway.byIds.mock.calls.length;
      gateway.byIds.mockClear();
      await service().read();
      expect(calls).toBe(gateway.byIds.mock.calls.length);
      expect(first.nodes.length).toBeGreaterThan(50);
    });

    const figures = () => {
      const reads: Array<{
        resolve: (awards: Map<string, AwardReads>) => void;
        reject: (error: Error) => void;
      }> = [];
      const ofMany = vi.fn(
        () =>
          new Promise<Map<string, AwardReads>>((resolve, reject) =>
            reads.push({ resolve, reject }),
          ),
      );
      let slugs = ['one'];
      const network = new NetworkViewService(
        {
          query: () =>
            Promise.resolve([
              {
                entities: slugs.map((slug) => ({ id: slug, slug, groups: [] })),
                relationships: [],
                people: [],
              },
            ]),
        } as unknown as DataSource,
        { ofMany } as unknown as EntityAwardsService,
        {
          read: () => Promise.reject(new Error('no figures')),
        } as unknown as EntityFundsService,
        { funding: vi.fn() } as unknown as CatalystProposalsService,
      );
      const awards = () =>
        new Map(
          slugs.map((slug) => [
            slug,
            { reads: [], administered: [], unavailable: [] },
          ]),
        );
      return {
        network,
        ofMany,
        reads,
        awards,
        list: (...now: string[]) => (slugs = now),
      };
    };

    it('gives the awards without totals when the totals cannot be read', async () => {
      vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const { network, ofMany, reads, awards } = figures();
      const reply = network.read();
      await vi.waitFor(() => expect(ofMany).toHaveBeenCalledOnce());
      reads[0].resolve(awards());
      expect(entity(await reply, 'one').awardedTotals).toBeNull();
    });

    it('does not replace the figures of the current entities with a slower read of older ones', async () => {
      vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const { network, ofMany, reads, awards, list } = figures();
      const before = network.read();
      await vi.waitFor(() => expect(ofMany).toHaveBeenCalledTimes(1));
      const old = awards();
      list('one', 'two');
      const after = network.read();
      await vi.waitFor(() => expect(ofMany).toHaveBeenCalledTimes(2));
      reads[1].resolve(awards());
      await after;
      reads[0].resolve(old);
      await before;
      await network.read();
      expect(ofMany).toHaveBeenCalledTimes(2);
    });

    it('logs a failed read once, however many requests it answers from older figures', async () => {
      let now = 1_800_000_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const { network, ofMany, reads, awards } = figures();
      const first = network.read();
      await vi.waitFor(() => expect(ofMany).toHaveBeenCalledTimes(1));
      reads[0].resolve(awards());
      await first;
      now += 10 * minute;
      warn.mockClear();
      await Promise.all([network.read(), network.read(), network.read()]);
      expect(ofMany).toHaveBeenCalledTimes(2);
      reads[1].reject(new Error('down'));
      const kept = () =>
        warn.mock.calls.filter(([line]) => /keeps older/.test(String(line)));
      await vi.waitFor(() => expect(kept()).not.toHaveLength(0));
      await new Promise(setImmediate);
      expect(kept()).toHaveLength(1);
    });
  });

  describe('people and relationships', () => {
    const people = [
      {
        id: personId(1),
        slug: 'ada-example',
        name: 'Ada Example',
        links: [{ url: 'https://example.test/ada', ...sourced }],
        roles: [
          { entityId: 'ent_txpipe', kind: 'founder', ...sourced },
          {
            entityId: 'ent_intersect',
            kind: 'board_member',
            startedOn: '2026-01-02',
            ...sourced,
          },
        ],
      },
      {
        id: personId(2),
        slug: 'grace-sample',
        name: 'Grace Sample',
        entityId: 'ent_grace_sample_works',
        roles: [{ entityId: 'ent_txpipe', kind: 'executive_lead', ...sourced }],
      },
    ];
    beforeAll(async () => {
      await addEntity('grace-sample-works', 'person');
      await addEntity('unnamed-shell');
      await db.query(
        `DELETE FROM entity_details WHERE entity_id='ent_unnamed_shell'`,
      );
      await db.query(
        `INSERT INTO entity_relationships(entity_id,kind,of_entity_id,started_on,basis,recorded_on,evidence)
         VALUES('ent_anvil','investor','ent_txpipe','2025-03-01','public_record','2026-12-31','Named at https://example.test/portfolio'),
           ('ent_unnamed_shell','parent','ent_txpipe',NULL,'public_record','2026-12-31','Named at https://example.test/portfolio')`,
      );
      await db.transaction((tx) => seedPeople(tx, { people }));
    });

    it('gives a relationship its direction, dates and source, and leaves out an entity the directory does not list', async () => {
      const { nodes, links } = await service().read();
      expect(links.filter(({ kind }) => kind === 'related')).toEqual([
        {
          kind: 'related',
          relation: 'investor',
          from: 'entity:anvil',
          to: 'entity:txpipe',
          startedOn: '2025-03-01',
          endedOn: null,
          source: {
            basis: 'public_record',
            recordedOn: '2026-12-31',
            urls: ['https://example.test/portfolio'],
          },
        },
      ]);
      expect(nodes.map(({ id }) => id)).not.toContain('entity:unnamed-shell');
    });

    it('draws a person with two roles, and a funded person once, as the entity', async () => {
      const view = await service().read();
      expect(view.nodes.filter(({ kind }) => kind === 'person')).toEqual([
        {
          id: 'person:ada-example',
          kind: 'person',
          slug: 'ada-example',
          name: 'Ada Example',
          links: [{ url: 'https://example.test/ada', source }],
        },
      ]);
      expect(JSON.stringify(view)).not.toContain('private note');
      expect(entity(view, 'grace-sample-works').person).toEqual({
        slug: 'grace-sample',
        links: [],
      });
      expect(
        view.links
          .filter((l) => l.kind === 'role')
          .map(({ from, role, to, startedOn }) => [from, role, to, startedOn]),
      ).toEqual([
        [
          'person:ada-example',
          'board_member',
          'funder:intersect-grants',
          '2026-01-02',
        ],
        ['person:ada-example', 'founder', 'entity:txpipe', null],
        ['entity:grace-sample-works', 'executive_lead', 'entity:txpipe', null],
      ]);
    });

    it('drops a removed person at once, while the awards are still kept', async () => {
      const network = service();
      await network.read();
      gateway.byIds.mockClear();
      await db.transaction((tx) => removePerson(tx, personId(1)));
      const reply = JSON.stringify(await network.read());
      expect(reply).not.toMatch(/ada-example|Ada Example|per_/);
      expect(gateway.byIds).not.toHaveBeenCalled();
    });

    it('stays under 40 KB compressed with 200 people', async () => {
      const crowd = Array.from({ length: 200 }, (_, i) => ({
        id: personId(1000 + i),
        slug: `invented-person-${i}`,
        name: `Invented Person ${i}`,
        links: [{ url: `https://example.test/people/${i * 7919}`, ...sourced }],
        roles: ['founder', 'board_member'].map((kind) => ({
          entityId: i % 2 ? 'ent_txpipe' : 'ent_anvil',
          kind,
          ...sourced,
          evidence: `Named on the team page, read on 31 December 2026: https://example.test/team/${i * 104729}/${kind}`,
        })),
      }));
      await db.transaction((tx) => seedPeople(tx, { people: crowd }));
      const view = await service().read();
      expect(view.nodes.filter(({ kind }) => kind === 'person')).toHaveLength(
        200,
      );
      expect(gzipSync(JSON.stringify(view)).length).toBeLessThan(40_000);
    });
  });

  it('shows a merged entity once, under its current address, without waiting for the kept awards', async () => {
    const network = service();
    const before = await network.read();
    expect(entity(before, 'half-a')).toBeDefined();
    await db.transaction((tx) => mergeNetwork(tx, 'ent_half_a', 'ent_half_b'));
    await db.query(
      `DELETE FROM entity_governance_actions WHERE entity_id='ent_half_a'`,
    );
    const view = await network.read();
    expect(entity(view, 'half-a')).toBeUndefined();
    const [line] = received(view, 'entity:half-b');
    expect(line).toMatchObject({ awards: 1, totals: [{ currency: 'ADA' }] });
    expect(line).not.toHaveProperty('shared');
  });
});
