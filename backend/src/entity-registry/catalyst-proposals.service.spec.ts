import {
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HttpService } from '@nestjs/axios';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  catalystSlugs,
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

function setup(
  pages: unknown[] | Error,
  byGroup: Record<string, unknown[]> = {},
) {
  const get = vi.fn((url: string) => {
    if (pages instanceof Error) return throwError(() => pages);
    const params = new URL(url).searchParams;
    const page = Number(params.get('page'));
    return of({
      data: (byGroup[params.get('groups') ?? ''] ?? pages)[page - 1],
    });
  });
  const config = {
    get: () => 'https://ce.test/api',
  } as unknown as ConfigService;
  const service = new CatalystProposalsService(config, {
    get,
  } as unknown as HttpService);
  return { service, get };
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
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('404s for an entity without linked proposals, without calling upstream', async () => {
    const { service, get } = setup([]);
    await expect(service.read('intersect')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('asks Catalyst Explorer for the group by id and reads every page', async () => {
    const { service, get } = setup([
      {
        data: [row({ id: 'a', fund: { title: 'Fund 9' } })],
        next_page_url: 'https://ce.test/api/proposals?page=2',
        total: 3,
      },
      {
        data: [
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
        next_page_url: null,
        total: 3,
      },
    ]);
    const result = await service.read('liqwid-labs');
    const first = new URL(get.mock.calls[0][0]);
    expect(first.origin + first.pathname).toBe('https://ce.test/api/proposals');
    expect(first.searchParams.get('groups')).toBe(
      catalystGroupsFor('liqwid-labs')[0].id,
    );
    expect(first.searchParams.get('per_page')).toBe('60');
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.groups).toEqual([
      {
        slug: 'liqwid',
        url: 'https://www.catalystexplorer.com/en/groups/liqwid/proposals',
      },
    ]);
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

  describe('funding', () => {
    const page = [{ data: [row()], next_page_url: null, total: 1 }];
    const ada = {
      totals: [{ currency: 'ADA', awarded: 100000, received: 100000 }],
      unpublished: false,
    };

    it('answers for linked entities only, and shares one read between callers', async () => {
      const { service, get } = setup(page);
      const [first, second] = await Promise.all([
        service.funding(['txpipe', 'intersect']),
        service.funding(['txpipe']),
      ]);
      expect([...first]).toEqual([['txpipe', ada]]);
      expect([...second]).toEqual([['txpipe', ada]]);
      const reads = get.mock.calls.length;
      await service.funding(['txpipe']);
      expect(get).toHaveBeenCalledTimes(reads);
    });

    it('says when a funded proposal has no amount or an unknown currency, and never adds it', async () => {
      for (const gap of [{ amount_requested: null }, { currency: 'USDC' }]) {
        const { service } = setup([
          {
            data: [row(), row({ id: 'gap', ...gap })],
            next_page_url: null,
            total: 2,
          },
        ]);
        expect((await service.funding(['txpipe'])).get('txpipe')).toEqual({
          ...ada,
          unpublished: true,
        });
      }
    });

    it('says when what a funded proposal received is not published', async () => {
      const { service } = setup([
        {
          data: [row(), row({ id: 'gap', amount_received: null })],
          next_page_url: null,
          total: 2,
        },
      ]);
      expect((await service.funding(['txpipe'])).get('txpipe')).toMatchObject({
        unpublished: false,
        receivedUnpublished: true,
      });
    });

    it('gives the rows of linked entities, and null while they are not known', async () => {
      const { service } = setup(page);
      const known = await service.known(['txpipe', 'intersect']);
      expect([...known.keys()]).toEqual(['txpipe']);
      expect(known.get('txpipe')?.rows).toMatchObject([{ id: row().id }]);
      const down = setup(new Error('down'));
      expect([...(await down.service.known(['txpipe']))]).toEqual([
        ['txpipe', null],
      ]);
    });

    it('does not wait again for a caller that already did', async () => {
      const { service, get } = setup(page);
      get.mockReturnValue(NEVER);
      const answer = await service.known(['txpipe'], { wait: false });
      expect(answer.get('txpipe')).toBeNull();
    });

    it('answers at once with the last amounts while newer ones load or fail', async () => {
      const { service, get } = setup(page);
      await service.funding(['txpipe']);
      const reads = get.mock.calls.length;
      get.mockReturnValue(throwError(() => new Error('down')));
      vi.advanceTimersByTime(15 * 60_000);
      expect((await service.funding(['txpipe'])).get('txpipe')).toEqual(ada);
      await vi.advanceTimersByTimeAsync(0);
      const failed = get.mock.calls.length;
      expect(failed).toBeGreaterThan(reads);
      // A failed read is not asked for again on every page.
      expect((await service.funding(['txpipe'])).get('txpipe')).toEqual(ada);
      expect(get).toHaveBeenCalledTimes(failed);
      vi.advanceTimersByTime(60_000);
      await service.funding(['txpipe']);
      expect(get.mock.calls.length).toBeGreaterThan(failed);
    });

    it('gives a profile the last read at once, with its date, while a newer one loads', async () => {
      const { service, get } = setup(page);
      const first = await service.read('txpipe');
      get.mockReturnValue(NEVER);
      vi.advanceTimersByTime(15 * 60_000);
      expect(await service.read('txpipe')).toEqual(first);
    });

    it('waits two seconds at most for amounts it has never read', async () => {
      const { service, get } = setup(page);
      get.mockReturnValue(NEVER);
      const answer = service.funding(['txpipe']);
      await vi.advanceTimersByTimeAsync(2_000);
      expect((await answer).get('txpipe')).toBeNull();
    });

    it('reads every linked entity at the start', async () => {
      const { service } = setup(page);
      service.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(0);
      const known = await service.funding(catalystSlugs);
      expect(known.size).toBe(catalystSlugs.length);
      expect([...known.values()]).not.toContain(null);
    });
  });

  it('reads every group of an entity and counts a shared proposal once', async () => {
    const { service, get } = setup([], {
      'g-one': [
        {
          data: [
            row({ id: 'a', fund: { title: 'Fund 9' } }),
            row({ id: 'shared' }),
          ],
          next_page_url: null,
          total: 2,
        },
      ],
      'g-two': [
        {
          data: [
            row({ id: 'shared' }),
            row({ id: 'b', fund: { title: 'Fund 13' } }),
          ],
          next_page_url: null,
          total: 2,
        },
      ],
    });
    const result = await service.read('two-groups');
    expect(
      get.mock.calls.map(([url]) => new URL(url).searchParams.get('groups')),
    ).toEqual(['g-one', 'g-two']);
    expect(result.groups.map((g) => g.slug)).toEqual(['one', 'two']);
    expect(result.proposals.map((p) => p.id).sort()).toEqual([
      'a',
      'b',
      'shared',
    ]);
    expect(result.summary.total).toBe(3);
  });

  it('reads an entity without a group by proposal id', async () => {
    const [id] = catalystProposalIdsFor('zkfold');
    const { service, get } = setup([
      { data: [row({ id })], next_page_url: null, total: 1 },
    ]);
    const result = await service.read('zkfold');
    const { searchParams } = new URL(get.mock.calls[0][0]);
    expect(searchParams.get('ids')).toBe(
      catalystProposalIdsFor('zkfold').join(','),
    );
    expect(searchParams.has('groups')).toBe(false);
    expect(result.groups).toEqual([]);
    expect(result.summary.total).toBe(1);
  });

  it('splits a long list of ids into pages of 60', async () => {
    const ids = catalystProposalIdsFor('wada');
    expect(ids.length).toBeGreaterThan(60);
    const { service, get } = setup([
      { data: [], next_page_url: null, total: 0 },
    ]);
    await service.read('wada');
    const asked = get.mock.calls
      .map(([url]) => new URL(url).searchParams.get('ids'))
      .filter((value) => value !== null)
      .map((value) => value.split(','));
    expect(asked.map((part) => part.length)).toEqual([60, ids.length - 60]);
    expect(asked.flat()).toEqual(ids);
  });

  it('adds the linked proposals to those of the group, each counted once', async () => {
    const [group] = catalystGroupsFor('blink-labs');
    const [first, second] = catalystProposalIdsFor('blink-labs');
    const { service } = setup(
      [
        {
          data: [row({ id: first }), row({ id: second })],
          next_page_url: null,
          total: 2,
        },
      ],
      {
        [group.id]: [
          {
            data: [row({ id: 'a' }), row({ id: first })],
            next_page_url: null,
            total: 2,
          },
        ],
      },
    );
    const result = await service.read('blink-labs');
    expect(result.groups.map((g) => g.slug)).toEqual([group.slug]);
    expect(result.proposals.map((p) => p.id).sort()).toEqual(
      ['a', first, second].sort(),
    );
    expect(result.summary.total).toBe(3);
  });

  it('names the entity, not its ids, when a linked proposal is gone or a read fails', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const [id] = catalystProposalIdsFor('zkfold');
    await setup([
      { data: [row({ id })], next_page_url: null, total: 1 },
    ]).service.read('zkfold');
    await setup(new Error('down'))
      .service.read('zkfold')
      .catch(() => undefined);
    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      'Catalyst Explorer no longer has 15 of 16 proposals linked to zkfold',
      'Catalyst Explorer proposals failed for zkfold, by ids: down',
    ]);
    warn.mockRestore();
  });

  it('refuses an answer that ignored the id filter', async () => {
    const { service } = setup([
      { data: [row()], next_page_url: null, total: 11528 },
    ]);
    await expect(service.read('zkfold')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('answers 503 when any one of the groups cannot be read', async () => {
    const { service } = setup([], {
      'g-one': [{ data: [row()], next_page_url: null, total: 1 }],
      'g-two': [{ nope: true }],
    });
    await expect(service.read('two-groups')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('serves a repeat read from memory for 15 minutes', async () => {
    const { service, get } = setup([
      { data: [row()], next_page_url: null, total: 1 },
    ]);
    await service.read('txpipe');
    await service.read('txpipe');
    expect(get).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15 * 60_000 + 1);
    await service.read('txpipe');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('answers 503 when Catalyst Explorer fails or answers garbage', async () => {
    await expect(
      setup(new Error('down')).service.read('txpipe'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      setup([{ nope: true }]).service.read('txpipe'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses an answer that ignored the group filter instead of showing other groups', async () => {
    const { service } = setup([
      { data: [row()], next_page_url: 'https://ce.test/next', total: 10766 },
    ]);
    await expect(service.read('txpipe')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('refuses a page without a total, which could hide an ignored group filter', async () => {
    const { service } = setup([{ data: [row()], next_page_url: null }]);
    await expect(service.read('txpipe')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('stops at the page cap instead of following next links forever', async () => {
    const loop = {
      data: [row()],
      next_page_url: 'https://ce.test/next',
      total: 1,
    };
    const { service, get } = setup(Array.from({ length: 20 }, () => loop));
    await service.read('txpipe');
    expect(get).toHaveBeenCalledTimes(5);
  });
});
