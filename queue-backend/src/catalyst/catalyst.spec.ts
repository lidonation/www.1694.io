import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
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
import { CatalystProposals1798707600000 } from '../../../backend/src/migrations/1798707600000-CatalystProposals';
import { readEntity } from './catalyst.source';
import { CatalystStore } from './catalyst.store';
import { CatalystWorker } from './catalyst.worker';

/** What each entity is linked to. A test may change it. */
const linked = vi.hoisted(
  (): Record<'groups' | 'ids', Record<string, string[]>> => ({
    groups: {},
    ids: {},
  }),
);
vi.mock('./shared/catalyst-groups', () => ({
  catalystSlugs: ['acme', 'bolt'],
  catalystGroupsFor: (slug: string) =>
    (linked.groups[slug] ?? []).map((id) => ({ id })),
  catalystProposalIdsFor: (slug: string) => linked.ids[slug] ?? [],
}));

const row = (id: string, more: object = {}) => ({
  id,
  title: `Proposal ${id}`,
  slug: `${id}-f10`,
  status: 'complete',
  funding_status: 'funded',
  amount_requested: 100000,
  amount_received: '40000.5',
  currency: 'ADA',
  link: `https://www.catalystexplorer.com/en/proposals/${id}-f10`,
  fund: { title: 'Fund 10' },
  campaign: { title: 'F10: Development' },
  ...more,
});
const page = (rows: object[], more: object = {}) => ({
  data: rows,
  next_page_url: null,
  total: rows.length,
  ...more,
});

/** Catalyst Explorer: the proposals it has, and those of each group. */
let proposals: Record<string, object>;
let groups: Record<string, string[]>;
/** Answers in place of Catalyst Explorer when it returns something. */
let instead: (url: URL) => Response | undefined;
const fetchMock = vi.fn(async (input: string | URL, _init?: RequestInit) => {
  const url = new URL(input);
  const answer = instead(url);
  if (answer) return answer;
  const wanted =
    url.searchParams.get('ids')?.split(',') ??
    groups[url.searchParams.get('groups')];
  return Response.json(page(wanted.flatMap((id) => proposals[id] ?? [])));
});

const day1 = new Date('2026-12-31T05:05:00Z');
const day2 = new Date('2027-01-01T05:05:00Z');

beforeEach(() => {
  vi.useFakeTimers({ now: day1, toFake: ['Date'] });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  linked.groups = { acme: ['g1'] };
  linked.ids = { acme: ['c'], bolt: ['b', 'd'] };
  proposals = Object.fromEntries(
    ['a', 'b', 'c', 'd'].map((id) => [id, row(id)]),
  );
  groups = { g1: ['a', 'b'] };
  instead = () => undefined;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockClear();
});

describe('reading an entity', () => {
  it('reads its groups and its linked proposals, each proposal once', async () => {
    linked.ids.acme = ['b', 'c'];
    const { proposals: read, missing } = await readEntity('acme');
    expect(read.map(({ id, groupId }) => [id, groupId])).toEqual([
      ['a', 'g1'],
      ['b', null],
      ['c', null],
    ]);
    expect(missing).toEqual([]);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe(
      'https://www.catalystexplorer.com/api/proposals',
    );
    expect(url.searchParams.get('groups')).toBe('g1');
  });

  it('reads every page', async () => {
    linked.ids = {};
    instead = (url) =>
      Response.json(
        url.searchParams.get('page') === '1'
          ? page([row('a')], { total: 2, next_page_url: 'https://ce.test/2' })
          : page([row('b')], { total: 2 }),
      );
    expect((await readEntity('acme')).proposals.map(({ id }) => id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('asks for at most 60 linked proposals at a time', async () => {
    const ids = Array.from({ length: 61 }, (_, i) => `p${i}`);
    linked.ids.bolt = ids;
    proposals = Object.fromEntries(ids.map((id) => [id, row(id)]));
    expect((await readEntity('bolt')).proposals).toHaveLength(61);
    expect(
      fetchMock.mock.calls.map(
        ([url]) => new URL(url).searchParams.get('ids').split(',').length,
      ),
    ).toEqual([60, 1]);
  });

  it('names a linked proposal that is gone', async () => {
    delete proposals.d;
    expect((await readEntity('bolt')).missing).toEqual(['d']);
  });

  it('refuses a first reading without any proposal of its groups', async () => {
    linked.ids = {};
    groups.g1 = [];
    await expect(readEntity('acme')).rejects.toThrow(
      'no linked proposals were in the reply',
    );
  });

  it.each(['', ' ', 'n/a'])('refuses the amount "%s"', async (amount) => {
    proposals.d = row('d', { amount_received: amount });
    await expect(readEntity('bolt')).rejects.toThrow('unexpected shape');
  });

  it.each([
    ['ignores the filter', page([row('a')], { total: 11528 }), 'not applied'],
    ['has no total', { data: [row('a')] }, 'unexpected shape'],
    ['has fewer rows than its total', page([row('b')], { total: 2 }), '1 of 2'],
    ['has none of the linked proposals', page([]), 'none of the linked'],
  ])('refuses a reply that %s', async (_name, body, reason) => {
    instead = () => Response.json(body);
    await expect(readEntity('bolt')).rejects.toThrow(reason);
  });
});

it('queues one run at boot', async () => {
  const add = vi.fn();
  await new CatalystWorker({} as never, { add } as never).onModuleInit();
  expect(add).toHaveBeenCalledWith(
    'catalyst-proposals-job',
    {},
    expect.objectContaining({
      deduplication: { id: 'catalyst-proposals-boot' },
    }),
  );
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('the daily Catalyst reading (#914, Postgres)', () => {
  const schema = `catalyst_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const run = (at = day1) => {
    vi.setSystemTime(at);
    return new CatalystWorker(new CatalystStore(db), {} as never).process();
  };
  const saved = async () => ({
    reads: await db.query<object[]>(
      'SELECT entity_slug AS slug,read_at FROM catalyst_entity_reads ORDER BY 1',
    ),
    links: (
      await db.query<{ link: string }[]>(
        `SELECT concat_ws(' ',entity_slug,proposal_id,group_id) AS link
         FROM catalyst_entity_proposals ORDER BY 1`,
      )
    ).map(({ link }) => link),
    proposals: await db.query<{ id: string; title: string; read_at: Date }[]>(
      'SELECT * FROM catalyst_proposals ORDER BY id',
    ),
  });

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
  });
  beforeEach(async () => {
    await db.query(`DROP SCHEMA "${schema}" CASCADE`);
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.transaction(({ queryRunner }) =>
      new CatalystProposals1798707600000().up(queryRunner),
    );
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('saves a proposal of two entities once, linked to both', async () => {
    await expect(run()).resolves.toEqual({ entities: 2 });
    const { reads, links, proposals: rows } = await saved();
    expect(reads).toEqual([
      { slug: 'acme', read_at: day1 },
      { slug: 'bolt', read_at: day1 },
    ]);
    expect(links).toEqual([
      'acme a g1',
      'acme b g1',
      'acme c',
      'bolt b',
      'bolt d',
    ]);
    expect(rows.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
    expect(rows[0]).toEqual({
      id: 'a',
      title: 'Proposal a',
      fund: 'Fund 10',
      campaign: 'F10: Development',
      status: 'complete',
      funding_status: 'funded',
      amount_requested: '100000',
      amount_received: '40000.5',
      currency: 'ADA',
      link: 'https://www.catalystexplorer.com/en/proposals/a-f10',
      slug: 'a-f10',
      read_at: day1,
    });
  });

  it('takes over what changed the next day, and keeps a missing amount missing', async () => {
    await run();
    proposals.a = row('a', { title: 'New', amount_received: null });
    proposals.e = row('e');
    groups.g1.push('e');
    await run(day2);
    const { links, proposals: rows } = await saved();
    expect(links).toContain('acme e g1');
    expect(rows[0]).toMatchObject({
      title: 'New',
      amount_received: null,
      read_at: day2,
    });
  });

  it.each<[string, () => void, string]>([
    [
      'Catalyst Explorer answers 503',
      () => (instead = () => new Response('no server', { status: 503 })),
      'answered 503 (acme, bolt)',
    ],
    [
      'it does not answer in time',
      () =>
        (instead = () => {
          throw new DOMException('timed out', 'TimeoutError');
        }),
      'timed out (acme, bolt)',
    ],
    [
      'the replies are empty',
      () => (proposals = {}),
      'none of the linked proposals was in the reply (acme, bolt)',
    ],
  ])('leaves every saved row alone when %s', async (_name, fail, reason) => {
    await run();
    const before = await saved();
    fail();
    await expect(run(day2)).rejects.toThrow(reason);
    expect(await saved()).toEqual(before);
  });

  it('leaves the rows of one entity alone when its reply is short, and saves the other', async () => {
    await run();
    const before = await saved();
    // The reply is complete by its own total, but a saved proposal is not in it.
    groups.g1 = ['b'];
    proposals.c = row('c', { title: 'Not taken over' });
    await expect(run(day2)).rejects.toThrow(
      'leaves out 1 saved proposals, such as a (acme)',
    );
    const after = await saved();
    expect(after.reads).toEqual([
      { slug: 'acme', read_at: day1 },
      { slug: 'bolt', read_at: day2 },
    ]);
    expect(after.links).toEqual(before.links);
    expect(after.proposals.find(({ id }) => id === 'c').title).toBe(
      'Proposal c',
    );
  });

  it('keeps nothing of an entity whose first reading fails half way', async () => {
    instead = (asked) =>
      asked.searchParams.get('ids') === 'c'
        ? new Response('no server', { status: 503 })
        : undefined;
    await expect(run()).rejects.toThrow('answered 503 (acme)');
    expect((await saved()).reads).toEqual([{ slug: 'bolt', read_at: day1 }]);
  });

  it('drops a link that we no longer make, and keeps the proposal', async () => {
    await run();
    linked.groups = {};
    linked.ids.bolt = ['b'];
    await run(day2);
    const { links, proposals: rows } = await saved();
    expect(links).toEqual(['acme c', 'bolt b']);
    expect(rows).toHaveLength(4);
  });

  it('keeps a proposal of a dropped group that we still link by its ID', async () => {
    await run();
    const before = await saved();
    linked.groups = {};
    linked.ids.acme = ['a', 'c'];
    delete proposals.a;
    await expect(run(day2)).rejects.toThrow(
      'leaves out 1 saved proposals, such as a (acme)',
    );
    expect((await saved()).links.filter((l) => l.startsWith('acme'))).toEqual(
      before.links.filter((l) => l.startsWith('acme')),
    );
  });

  it('never replaces a newer reading with an older one', async () => {
    await run(day2);
    const before = await saved();
    proposals.a = row('a', { title: 'Older' });
    await run(day1);
    expect(await saved()).toEqual(before);
  });
});
