import { randomUUID } from 'node:crypto';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CatalystProposals1798707600000 } from '../migrations/1798707600000-CatalystProposals';
import {
  completionOf,
  summarise,
  toCatalystProposal,
} from './catalyst-proposals.contract';
import { CatalystProposalsService } from './catalyst-proposals.service';
import {
  catalystGroupsFor,
  catalystGroups,
  catalystProposalIdsFor,
  catalystProposalLinks,
  hasCatalystProposals,
} from './catalyst-groups';
import catalogue from './data/public-record-2026-12-21-v3.json';
import builderDao from './data/builder-dao-members-2026-12-28.json';
import primeGrantees from './data/prime-grantees-2026-12-27.json';

// An entity that runs two Catalyst Explorer groups; no curated entity does yet.
vi.mock('./catalyst-groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./catalyst-groups')>();
  const groups = {
    ...actual.catalystGroups,
    'two-groups': [
      { id: 'g-one', slug: 'one', recordedOn: '2026-12-22', evidence: 'test' },
      { id: 'g-two', slug: 'two', recordedOn: '2026-12-22', evidence: 'test' },
    ],
  } as typeof actual.catalystGroups;
  return {
    ...actual,
    catalystGroups: groups,
    catalystGroupsFor: (slug: string) =>
      Object.hasOwn(groups, slug) ? groups[slug] : [],
    hasCatalystProposals: (slug: string) =>
      slug === 'two-groups' || actual.hasCatalystProposals(slug),
  };
});

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  title: 'Pallas',
  slug: 'pallas-f10',
  status: 'complete',
  funding_status: 'funded',
  amount_requested: 100000,
  amount_received: 100000,
  currency: 'ADA',
  link: 'https://www.catalystexplorer.com/en/proposals/pallas-f10',
  fund: { title: 'Fund 10' },
  campaign: { title: 'F10:  Development &  Infrastructure' },
  ...overrides,
});

const readAt = new Date('2026-12-31T05:05:00Z');
/** What the queue saved, by entity. An entity it never read is absent. */
function setup(saved: Record<string, object[]>) {
  const query = vi.fn(async (_sql: string, [slugs]: [string[]]) =>
    slugs.flatMap((slug) =>
      Object.hasOwn(saved, slug)
        ? [{ slug, read_at: readAt, rows: saved[slug] }]
        : [],
    ),
  );
  const service = new CatalystProposalsService({ query } as never);
  return { service, query };
}

describe('catalystGroupsFor', () => {
  it('links curated entities, including a group under a different slug', () => {
    expect(catalystGroupsFor('txpipe').map((g) => g.slug)).toEqual(['txpipe']);
    expect(catalystGroupsFor('blink-labs').map((g) => g.slug)).toEqual([
      'blinklabs-io',
    ]);
  });
  it('links only slugs a current catalogue holds', () => {
    const slugs = new Set([
      ...[catalogue, builderDao, primeGrantees].flatMap((c) =>
        c.entities.map((e) => e.slug),
      ),
      'two-groups',
    ]);
    expect(
      [
        ...Object.keys(catalystGroups),
        ...Object.keys(catalystProposalLinks),
      ].filter((s) => !slugs.has(s)),
    ).toEqual([]);
  });
  it('never lists the same group twice', () => {
    const ids = Object.values(catalystGroups).flatMap((g) =>
      g.map((x) => x.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
  it.each(['intersect', '__proto__', 'constructor', 'toString'])(
    'has no group for %s',
    (slug) => expect(catalystGroupsFor(slug)).toEqual([]),
  );
});

describe('catalystProposalLinks', () => {
  const links = Object.entries(catalystProposalLinks);
  it('links an entity that has no group, such as zkFold', () => {
    expect(catalystGroupsFor('zkfold')).toEqual([]);
    expect(catalystProposalIdsFor('zkfold')).toHaveLength(16);
    expect(hasCatalystProposals('zkfold')).toBe(true);
    expect(hasCatalystProposals('txpipe')).toBe(true);
  });
  it.each(['intersect', '__proto__', 'constructor'])(
    'has nothing for %s',
    (slug) => {
      expect(catalystProposalIdsFor(slug)).toEqual([]);
      expect(hasCatalystProposals(slug)).toBe(false);
    },
  );
  it('gives every link a proposal id, a reason and plain text', () => {
    for (const [slug, rows] of links) {
      expect(new Set(rows.map((r) => r.id)).size, slug).toBe(rows.length);
      for (const row of rows) {
        expect(row.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
        expect([
          'profile',
          'title',
          'website',
          'summary',
          'group',
          'team',
        ]).toContain(row.basis);
        expect(`${row.title}${row.proposer ?? ''}`).not.toMatch(/<\/?[a-z]/i);
      }
    }
  });
  it('gives the title as the reason only when it names the entity', () => {
    // Names a title may use that the slug does not start with.
    const alsoKnownAs: Record<string, string> = {
      fluidtokens: 'fluid',
      'input-output': 'iog',
      'splash-labs': 'ergodex',
      'sundaeswap-labs': 'sundae',
      vtechcom: 'vtc',
      zkfold: 'encoins',
    };
    const plain = (text: string) =>
      text
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const unnamed = links.flatMap(([slug, rows]) =>
      rows
        .filter((row) => row.basis === 'title')
        .filter(({ title }) => {
          const names = [slug.split('-')[0], alsoKnownAs[slug] ?? slug];
          return !names.some((name) => plain(title).includes(plain(name)));
        })
        .map((row) => `${slug}: ${row.title}`),
    );
    expect(unnamed).toEqual([]);
  });
});

describe('completionOf', () => {
  it.each([
    ['complete', 'completed'],
    ['in_progress', 'open'],
    ['onboarding', 'open'],
    ['terminated', 'did-not-finish'],
    ['paused', 'did-not-finish'],
    ['unfunded', 'not-started'],
    ['pending', 'not-started'],
    ['canceled', 'not-started'],
    ['withdrawn', 'not-started'],
    [null, 'not-started'],
  ])('maps %s to %s', (status, completion) => {
    expect(completionOf(status)).toBe(completion);
  });
});

describe('toCatalystProposal', () => {
  it('keeps the five fields, completion and the Catalyst Explorer link', () => {
    expect(toCatalystProposal(row())).toEqual({
      id: 'p1',
      title: 'Pallas',
      fund: 'Fund 10',
      campaign: 'F10: Development & Infrastructure',
      fundingStatus: 'funded',
      completion: 'completed',
      paused: false,
      currency: 'ADA',
      amount: 100000,
      paid: null,
      received: 100000,
      url: 'https://www.catalystexplorer.com/en/proposals/pallas-f10',
    });
  });

  it('totals awarded against received for funded proposals only, one currency at a time', () => {
    const proposals = [
      row({ id: 'a', amount_requested: 300000, amount_received: 120000 }),
      row({ id: 'b', status: 'terminated', amount_received: 25000 }),
      row({
        id: 'c',
        currency: 'USD',
        amount_requested: 50000,
        amount_received: null,
      }),
      row({ id: 'd', funding_status: 'not_approved', amount_received: 0 }),
    ].map(toCatalystProposal);
    expect(summarise(proposals).funding).toEqual([
      { currency: 'ADA', awarded: 400000, received: 145000 },
      { currency: 'USD', awarded: 50000, received: 0 },
    ]);
    expect(summarise([]).funding).toEqual([]);
  });

  it('keeps USDM apart from ada and dollars', () => {
    const proposals = ['ADA', 'USD', 'USDM'].map((currency) =>
      toCatalystProposal(row({ id: currency, currency })),
    );
    expect(proposals.map((p) => p.currency)).toEqual(['ADA', 'USD', 'USDM']);
    expect(summarise(proposals).funding.map((f) => f.currency)).toEqual([
      'ADA',
      'USD',
      'USDM',
    ]);
  });

  it('shows what was paid for a proposal that did not finish', () => {
    const p = toCatalystProposal(
      row({ status: 'paused', amount_received: 55200, currency: 'USD' }),
    );
    expect(p).toMatchObject({
      completion: 'did-not-finish',
      paused: true,
      currency: 'USD',
      amount: 100000,
      paid: 55200,
    });
  });

  it('never links anywhere but Catalyst Explorer', () => {
    expect(
      toCatalystProposal(row({ link: 'https://evil.example/x' })).url,
    ).toBe('https://www.catalystexplorer.com/en/proposals/pallas-f10');
  });
});

describe('CatalystProposalsService', () => {
  const ada = {
    totals: [{ currency: 'ADA', awarded: 100000, received: 100000 }],
    unpublished: false,
    readAt: readAt.toISOString(),
  };

  it('404s for an entity without linked proposals, without reading anything', async () => {
    const { service, query } = setup({});
    await expect(service.read('intersect')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('gives the saved proposals with the date they were read, newest fund first', async () => {
    const { service } = setup({
      'two-groups': [
        row({ id: 'a', fund: { title: 'Fund 9' } }),
        row({
          id: 'b',
          fund: { title: 'Fund 13' },
          status: 'in_progress',
          amount_received: 40000,
        }),
        row({
          id: 'c',
          funding_status: 'over_budget',
          status: 'unfunded',
          fund: { title: 'Fund 13' },
          title: 'Apollo',
        }),
      ],
    });
    const result = await service.read('two-groups');
    expect(result.readAt).toBe('2026-12-31T05:05:00.000Z');
    expect(result.groups).toEqual(
      ['one', 'two'].map((slug) => ({
        slug,
        url: `https://www.catalystexplorer.com/en/groups/${slug}/proposals`,
      })),
    );
    expect(result.proposals.map((p) => p.id)).toEqual(['c', 'b', 'a']);
    expect(result.summary).toEqual({
      total: 3,
      funded: 2,
      notFunded: 1,
      completed: 1,
      open: 1,
      didNotFinish: 0,
      funding: [{ currency: 'ADA', awarded: 200000, received: 140000 }],
    });
  });

  it('is unavailable, not empty, while nothing was saved', async () => {
    const { service } = setup({});
    await expect(service.read('txpipe')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect([...(await service.known(['txpipe', 'intersect']))]).toEqual([
      ['txpipe', null],
    ]);
    expect([...(await service.funding(['txpipe', 'intersect']))]).toEqual([
      ['txpipe', null],
    ]);
  });

  it('reads many entities at once, and answers for linked ones only', async () => {
    const { service, query } = setup({ txpipe: [row()], zkfold: [] });
    const funding = await service.funding(['txpipe', 'intersect', 'zkfold']);
    expect([...funding]).toEqual([
      ['txpipe', ada],
      ['zkfold', { ...ada, totals: [] }],
    ]);
    expect(query).toHaveBeenCalledOnce();
  });

  it.each([{ amount_requested: null }, { currency: 'USDC' }])(
    'says when a funded proposal has %o, and never adds it',
    async (gap) => {
      const { service } = setup({
        txpipe: [row(), row({ id: 'gap', ...gap })],
      });
      expect((await service.funding(['txpipe'])).get('txpipe')).toEqual({
        ...ada,
        unpublished: true,
      });
    },
  );

  it('says when what a funded proposal received is not published', async () => {
    const { service } = setup({
      txpipe: [row(), row({ id: 'gap', amount_received: null })],
    });
    expect((await service.funding(['txpipe'])).get('txpipe')).toMatchObject({
      unpublished: false,
      receivedUnpublished: true,
    });
  });
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('the saved copy (#914, Postgres)', () => {
  const schema = `catalyst_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(({ queryRunner }) =>
      new CatalystProposals1798707600000().up(queryRunner),
    );
    await db.query(`
      INSERT INTO catalyst_proposals VALUES
        ('p1','Pallas','Fund 10','F10: Development','complete','funded',100000,40000.5,'ADA',NULL,'pallas-f10','2026-12-31T05:05Z'),
        ('p2','Oura',NULL,NULL,NULL,'funded',5000,NULL,'USDM',NULL,NULL,'2026-12-31T05:05Z');
      INSERT INTO catalyst_entity_reads VALUES
        ('txpipe','2026-12-31T05:05Z'),('blink-labs','2026-12-30T05:05Z'),('mlabs','2026-12-31T05:05Z');
      INSERT INTO catalyst_entity_proposals VALUES
        ('txpipe','p1','g1'),('txpipe','p2',NULL),('blink-labs','p1',NULL);
    `);
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('gives a proposal of two entities to both, and tells empty from never read', async () => {
    const known = await new CatalystProposalsService(db).known([
      'txpipe',
      'blink-labs',
      'mlabs',
      'zkfold',
    ]);
    const pallas = row({
      id: 'p1',
      amount_received: 40000.5,
      link: null,
      campaign: { title: 'F10: Development' },
    });
    expect(Object.fromEntries(known)).toEqual({
      txpipe: {
        readAt: '2026-12-31T05:05:00.000Z',
        rows: [
          pallas,
          {
            id: 'p2',
            title: 'Oura',
            slug: null,
            status: null,
            funding_status: 'funded',
            amount_requested: 5000,
            amount_received: null,
            currency: 'USDM',
            link: null,
            fund: { title: null },
            campaign: { title: null },
          },
        ],
      },
      'blink-labs': { readAt: '2026-12-30T05:05:00.000Z', rows: [pallas] },
      mlabs: { readAt: '2026-12-31T05:05:00.000Z', rows: [] },
      zkfold: null,
    });
  });
});
