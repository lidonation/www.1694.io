import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError } from 'bullmq';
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
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { FundingGroups1796175000000 } from '../../../backend/src/migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../../../backend/src/migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../../../backend/src/migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../../../backend/src/migrations/1796422000000-EntityClaims';
import { EntityActionTies1796424700000 } from '../../../backend/src/migrations/1796424700000-EntityActionTies';
import { EntityMerges1796425500000 } from '../../../backend/src/migrations/1796425500000-EntityMerges';
import { EntityWorkRecords1798452000000 } from '../../../backend/src/migrations/1798452000000-EntityWorkRecords';
import { GithubRepositories1798509600000 } from '../../../backend/src/migrations/1798509600000-GithubRepositories';
import { RepositoryReach1798800000000 } from '../../../backend/src/migrations/1798800000000-RepositoryReach';
import { GithubRepositoryWork1798848000000 } from '../../../backend/src/migrations/1798848000000-GithubRepositoryWork';
import { GithubActivityStore, type WorkItem } from './github-activity.store';
import { GithubActivityWorker } from './github-activity.worker';
import { GitHubSource, isVersion } from './github.source';
import { lastWeeks } from './weeks';

const token = 'github_pat_fixture01SECRET';
/** A Tuesday. The 52 weeks start on Monday 5 January 2026. */
const now = new Date('2026-12-29T04:20:00Z');
const later = (hours: number) => new Date(now.valueOf() + hours * 3_600_000);

type Tag = { name: string; tagged?: string; committed?: string };
type Work = {
  number?: number;
  state: 'open' | 'closed' | 'merged' | 'published' | 'draft';
  title?: string;
  /** When it was closed, merged or published. */
  at?: string;
  updated?: string;
};
type Fixture = {
  id: string;
  name: string;
  fork?: boolean;
  gone?: boolean;
  /** Newest first, as GitHub returns them. */
  commits: string[];
  /** The GitHub account behind each of those commits; null when there is none. */
  authors?: (string | number | null)[];
  forks?: number;
  tags: Tag[];
  work: Work[];
  /** Names it had before; GitHub sends them on. */
  formerly?: string[];
  description?: string;
};
const repo = (id: string, name: string, more: Partial<Fixture> = {}) => ({
  id,
  name,
  commits: ['2026-12-28T10:00:00Z'],
  tags: [],
  work: [],
  ...more,
});

let github: Fixture[];
/** Answers instead of GitHub when it returns something. */
let intercept: (
  query: string,
  variables: Record<string, string>,
) => Response | undefined;
const pageOf = <T>(rows: T[], after: string | null, size = 2) => {
  const from = Number(after ?? 0);
  return {
    pageInfo: {
      hasNextPage: from + size < rows.length,
      endCursor: String(from + size),
    },
    nodes: rows.slice(from, from + size),
  };
};
const rowOf = ({ id, name, fork = false }: Fixture) => ({
  id,
  nameWithOwner: name,
  url: `https://github.com/${name}`,
  isFork: fork,
  isPrivate: false,
});
const accountOf = (account: string | number | null) =>
  account === null
    ? null
    : typeof account === 'number'
      ? { id: `U_${account}`, databaseId: account }
      : { id: account, databaseId: 1 };
const notFound = (path: string) => ({
  type: 'NOT_FOUND',
  path: [path],
  message: 'Could not resolve it.',
});
/** The connections of a repository that the query asks for, from the cursor it gives. */
const workPage = (found: Fixture, query: string) => {
  const rows: Record<string, unknown[]> = {
    commits: found.commits
      .filter((at) => at >= /since: "(.*?)"/.exec(query)?.[1])
      .map((committedDate) => ({ committedDate })),
    ...Object.fromEntries(
      (['open', 'closed', 'merged', 'releases'] as const).map((name) => [
        name,
        found.work
          .filter(({ state }) =>
            name === 'releases'
              ? state === 'published' || state === 'draft'
              : state === name,
          )
          .map(({ number, state, title = `Item ${number}`, at, updated }) =>
            name === 'releases'
              ? {
                  name: title,
                  tagName: 'v1',
                  url: `https://github.com/${found.name}/releases/tag/${title || 'v1'}`,
                  isDraft: state === 'draft',
                  publishedAt: at ?? null,
                  updatedAt: updated ?? at ?? '2026-12-01T00:00:00Z',
                }
              : {
                  number,
                  title,
                  url: `https://github.com/${found.name}/${name === 'merged' ? 'pull' : 'issues'}/${number}`,
                  updatedAt: updated ?? at,
                  ...(name === 'closed' ? { closedAt: at } : {}),
                  ...(name === 'merged' ? { mergedAt: at } : {}),
                },
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ]),
    ),
  };
  const page = (name: string) => {
    const asked = new RegExp(
      `${name}: \\w+\\(first: 100, after: (?:null|"(\\d+)")`,
    ).exec(query);
    return asked ? { [name]: pageOf(rows[name], asked[1] ?? null) } : {};
  };
  return {
    ...(query.includes('commits: history(') && found.commits.length
      ? { defaultBranchRef: { target: page('commits') } }
      : { defaultBranchRef: null }),
    ...page('open'),
    ...page('closed'),
    ...page('merged'),
    ...page('releases'),
  };
};
const refused = (status: number, headers = {}, message = 'No') =>
  Response.json({ message }, { status, headers });

const fetchMock = vi.fn((_address: string, options: RequestInit) => {
  const { query, variables } = JSON.parse(options.body as string) as {
    query: string;
    variables: Record<string, string>;
  };
  const instead = intercept(query, variables);
  if (instead) return Promise.resolve(instead);
  const there = github.filter(({ gone }) => !gone);
  if (query.includes('repositoryOwner')) {
    const owned = there.filter(
      ({ name }) => name.split('/')[0].toLowerCase() === variables.owner,
    );
    return Promise.resolve(
      Response.json({
        data: {
          repositoryOwner: owned.length
            ? { repositories: pageOf(owned.map(rowOf), variables.after) }
            : null,
        },
      }),
    );
  }
  if (/history\(|issues\(|pullRequests\(|releases\(/.test(query)) {
    const found = there.find(({ id }) => id === variables.id);
    if (!found)
      return Promise.resolve(
        Response.json({ data: { node: null }, errors: [notFound('node')] }),
      );
    if (!variables.since)
      return Promise.resolve(
        Response.json({ data: { node: workPage(found, query) } }),
      );
    const since = found.commits
      .map((committedDate, i) => ({
        committedDate,
        author: { user: accountOf(found.authors?.[i] ?? null) },
      }))
      .filter(({ committedDate }) => committedDate >= variables.since);
    return Promise.resolve(
      Response.json({
        data: {
          node: {
            description: found.description ?? null,
            forkCount: found.forks ?? 0,
            primaryLanguage: found.commits.length ? { name: 'Rust' } : null,
            defaultBranchRef: found.commits.length
              ? {
                  name: 'trunk',
                  target: {
                    committedDate: found.commits[0],
                    ...(variables.readCommits
                      ? {
                          history: pageOf(since, variables.commits),
                        }
                      : {}),
                  },
                }
              : null,
            ...(variables.readTags
              ? {
                  refs: pageOf(
                    found.tags.map(({ name, tagged, committed }) => ({
                      name,
                      target: tagged
                        ? { tagger: { date: tagged } }
                        : { committedDate: committed },
                    })),
                    variables.tags,
                  ),
                }
              : {}),
          },
        },
      }),
    );
  }
  const data: Record<string, object | null> = {};
  const errors: object[] = [];
  for (const [, key, owner, name, id] of query.matchAll(
    /(r\d+): (?:repository\(owner: "(.*?)", name: "(.*?)"\)|node\(id: "(.*?)"\))/g,
  )) {
    const wanted = `${owner}/${name}`;
    const found = there.find((one) =>
      id
        ? one.id === id
        : [one.name.toLowerCase(), ...(one.formerly ?? [])].includes(wanted),
    );
    data[key] = found ? rowOf(found) : null;
    if (!found) errors.push(notFound(key));
  }
  return Promise.resolve(
    Response.json({ data, ...(errors.length ? { errors } : {}) }),
  );
});
/** What was asked of GitHub about activity, by repository. */
const activityReads = () =>
  fetchMock.mock.calls
    .map(
      ([, { body }]) =>
        JSON.parse(body as string) as {
          query: string;
          variables: { id: string };
        },
    )
    .filter(({ query }) => query.includes('primaryLanguage'))
    .map(({ variables }) => variables.id);

const logged = { error: vi.fn(), warn: vi.fn() };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  logged.error = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
  logged.warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
  github = [];
  intercept = () => undefined;
});
afterEach(() => {
  // Whatever a test did, the token is never logged.
  expect(
    JSON.stringify([logged.error.mock.calls, logged.warn.mock.calls]),
  ).not.toContain('SECRET');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The chain, by `hash#index`: what an action is, and the epoch it was enacted in. */
const gateway = {
  byIds: vi.fn<GatewayActions['byIds']>(),
  epochBounds: vi.fn<GatewayActions['epochBounds']>(),
};
const worker = (store: object, value: string | null = token) =>
  new GithubActivityWorker(
    new ConfigService({
      GITHUB_PUBLIC_READ_TOKEN: value,
      CARDANO_NETWORK: 'mainnet',
    }),
    store as GithubActivityStore,
    gateway as unknown as GatewayActions,
    {} as never,
  );

describe('weeks', () => {
  it.each([
    ['a Monday at midnight', '2026-12-28T00:00:00Z', '2026-01-05'],
    ['the second before', '2026-12-27T23:59:59Z', '2025-12-29'],
    ['a Sunday', '2027-01-03T12:00:00Z', '2026-01-05'],
  ])('%s', (_name, at, first) => {
    expect(lastWeeks(new Date(at)).first.toISOString()).toBe(
      `${first}T00:00:00.000Z`,
    );
  });
});

describe('versions', () => {
  it.each(['v2', '1.4.0', 'core@1.9.0', 'cardano-node-10.1', 'chart-v3'])(
    '%s is one',
    (tag) => expect(isVersion(tag)).toBe(true),
  );
  it.each(['nightly', 'latest', 'dev2', 'unstable', 'conv2d'])(
    '%s is not',
    (tag) => expect(isVersion(tag)).toBe(false),
  );
});

describe('reading a repository', () => {
  const read = () => new GitHubSource(token).activity('R_1', lastWeeks(now));
  const inWeeks = (weeks: number[]) =>
    Object.fromEntries(weeks.map((n, i) => [i, n]).filter(([, n]) => n));

  it('puts each commit in its week, on the boundaries too, and drops older ones', async () => {
    // This one GitHub would leave out; the reader must not depend on that.
    const old = '2025-12-22T12:00:00Z';
    github = [
      repo('R_1', 'txpipe/dolos', {
        description: 'A node',
        commits: [
          '2026-12-29T04:00:00Z',
          '2026-12-28T00:00:00Z',
          '2026-12-27T23:59:59Z',
          // Not in date order, as after a merge.
          '2026-12-28T09:00:00+10:00',
          '2026-01-05T00:00:00Z',
          '2026-01-04T23:59:59Z',
          old,
        ],
      }),
    ];
    const activity = await read();
    expect(inWeeks(activity.weeklyCommits)).toEqual({ 0: 1, 50: 2, 51: 2 });
    expect(activity.weeklyCommits).toHaveLength(52);
    expect(activity).toMatchObject({
      description: 'A node',
      language: 'Rust',
      defaultBranch: 'trunk',
      lastCommitAt: '2026-12-29T04:00:00Z',
    });
  });

  it('counts the week a version was tagged in, and stops at the first old page', async () => {
    github = [
      repo('R_1', 'txpipe/dolos', {
        tags: [
          { name: 'nightly', committed: '2026-12-29T01:00:00Z' },
          { name: 'v2.0.0', tagged: '2026-12-28T01:00:00+02:00' },
          { name: 'v1.9.0', committed: '2026-12-21T00:00:00Z' },
          { name: 'v1.0.0', committed: '2025-06-01T00:00:00Z' },
          { name: 'v0.9.0', committed: '2025-05-01T00:00:00Z' },
        ],
      }),
    ];
    expect(inWeeks((await read()).weeklyVersions)).toEqual({ 50: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads an empty repository as a year without activity', async () => {
    github = [repo('R_1', 'txpipe/new', { commits: [] })];
    const activity = await read();
    expect(activity).toMatchObject({
      defaultBranch: null,
      lastCommitAt: null,
      language: null,
    });
    expect(inWeeks(activity.weeklyCommits)).toEqual({});
  });

  it('counts each account once, across pages, without bots or commits that have no account', async () => {
    const renovateBot = 25180681;
    github = [
      repo('R_1', 'txpipe/dolos', {
        forks: 108,
        commits: [
          ...Array<string>(6).fill('2026-12-28T10:00:00Z'),
          // Before the first week, though GitHub sent it: it was not in date order.
          '2026-01-04T23:59:59Z',
        ],
        authors: [101, 102, 'BOT_dependabot', null, renovateBot, 101, 103],
      }),
    ];
    intercept = (query, variables) => {
      variables.since = '2026-01-01T00:00:00Z';
      return undefined;
    };
    expect(await read()).toMatchObject({ contributors: 2, forks: 108 });
    // Two commits a page: no request more than the commits take.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('asks for the default branch only, and never for the name or email of who wrote a commit', async () => {
    github = [repo('R_1', 'txpipe/dolos')];
    await read();
    const [address, options] = fetchMock.mock.calls[0];
    expect(address).toBe('https://api.github.com/graphql');
    expect(options.headers).toMatchObject({ authorization: `Bearer ${token}` });
    const query = options.body as string;
    expect(query).toContain('defaultBranchRef');
    expect(query).toContain('author { user { id databaseId } }');
    expect(query).not.toMatch(/login|email|committer|author\s*{[^}]*name/i);
  });
});

describe('reading the work in a repository', () => {
  const since = '2026-12-09';
  const read = () => new GitHubSource(token).work('R_1', since, now);

  it('counts commits by day, from the first day to today', async () => {
    github = [
      repo('R_1', 'io/leios', {
        commits: [
          '2026-12-29T04:00:00Z',
          '2026-12-10T23:59:59Z',
          // Not in date order, as after a merge.
          '2026-12-28T23:00:00-02:00',
          '2026-12-09T00:00:00Z',
          '2026-12-08T23:59:59Z',
        ],
      }),
    ];
    const { dailyCommits } = await read();
    expect(dailyCommits).toHaveLength(21);
    expect(dailyCommits.slice(0, 3)).toEqual([1, 1, 0]);
    expect(dailyCommits.slice(-2)).toEqual([0, 2]);
  });

  it('reads every open issue, and what was finished since the first day', async () => {
    github = [
      repo('R_1', 'io/leios', {
        work: [
          { number: 1, state: 'open', updated: '2019-01-01T00:00:00Z' },
          { number: 2, state: 'open', updated: '2026-12-20T00:00:00Z' },
          { number: 3, state: 'open', updated: '2026-12-21T00:00:00Z' },
          { number: 4, state: 'closed', at: '2026-12-09T00:00:00Z' },
          // Closed before, and commented on since.
          {
            number: 5,
            state: 'closed',
            at: '2026-12-08T23:59:59Z',
            updated: '2026-12-22T00:00:00Z',
          },
          { number: 6, state: 'merged', at: '2026-12-10T00:00:00Z' },
          { state: 'published', title: 'v2', at: '2026-12-11T00:00:00Z' },
          { state: 'published', title: '', at: '2026-12-12T00:00:00Z' },
          { state: 'published', title: 'v0', at: '2025-12-11T00:00:00Z' },
          { state: 'draft', title: 'v3' },
        ],
      }),
    ];
    const { items } = await read();
    expect(
      items
        .map(({ kind, number, title, state }) =>
          [kind, number ?? title, state].join(' '),
        )
        .sort(),
    ).toEqual([
      'issue 1 open',
      'issue 2 open',
      'issue 3 open',
      'issue 4 closed',
      'pull_request 6 merged',
      // A release without a name goes by its tag.
      'release v1 published',
      'release v2 published',
    ]);
    expect(items.find(({ number }) => number === 4)).toEqual({
      kind: 'issue',
      number: 4,
      title: 'Item 4',
      url: 'https://github.com/io/leios/issues/4',
      state: 'closed',
      updatedAt: '2026-12-09T00:00:00Z',
      finishedAt: '2026-12-09T00:00:00Z',
    });
  });

  it('stops at pull requests that have not changed since the first day', async () => {
    github = [
      repo('R_1', 'io/leios', {
        work: [1, 2, 3, 4, 5, 6].map((number) => ({
          number,
          state: 'merged',
          at: `2026-1${number > 4 ? 2 : 1}-1${number}T00:00:00Z`,
        })),
      }),
    ];
    expect((await read()).items).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads an empty repository as one without work, and a deleted one as gone', async () => {
    github = [repo('R_1', 'io/new', { commits: [] })];
    const { dailyCommits, items } = await read();
    expect([dailyCommits.some(Boolean), items]).toEqual([false, []]);
    github = [];
    expect(await read()).toBeNull();
  });

  it('never asks for who wrote, closed or merged something', async () => {
    github = [repo('R_1', 'io/leios')];
    await read();
    expect(fetchMock.mock.calls[0][1].body).not.toMatch(
      /author|committer|email|user|login|actor|(closed|merged)By/i,
    );
  });
});

it('logs what else ends a run', async () => {
  const workItems = () => Promise.reject(new Error('No database'));
  await expect(worker({ workItems }).process()).rejects.toThrow('No database');
  expect(logged.error).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining('No database'),
  );
});

describe('a run that cannot use its token', () => {
  const store = { workItems: vi.fn(() => Promise.resolve([])) };

  it.each([
    ['is missing', null, 'it is not set'],
    ['is blank', ' ', 'it is not set'],
    // fetch() would repeat this one in its error.
    ['cannot be sent', `${token}\nX: SECRET`, 'not in the form'],
  ])('stops when it %s', async (_name, value, reason) => {
    const run = worker(store, value).process();
    await expect(run).rejects.toThrow(UnrecoverableError);
    await expect(run).rejects.toThrow(reason);
    expect(logged.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('GITHUB_PUBLIC_READ_TOKEN cannot be used'),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403])('stops when GitHub answers %i', async (status) => {
    store.workItems.mockResolvedValueOnce([
      { entityId: 'a', kind: 'github_organisation', ref: 'x', leftOut: [] },
      { entityId: 'a', kind: 'github_organisation', ref: 'y', leftOut: [] },
    ] as never);
    intercept = () => refused(status);
    await expect(worker(store).process()).rejects.toThrow(UnrecoverableError);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(logged.error).toHaveBeenCalledOnce();
  });
});

it('queues one shared run at boot', async () => {
  const add = vi.fn();
  await new GithubActivityWorker(
    {} as never,
    {} as never,
    {} as never,
    { add } as never,
  ).onModuleInit();
  expect(add).toHaveBeenCalledWith(
    'github-activity-job',
    {},
    expect.objectContaining({ deduplication: { id: 'github-activity-boot' } }),
  );
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('the daily GitHub reading (#888, Postgres)', () => {
  const schema = `github_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let store: GithubActivityStore;

  const hold = async (
    entityId: string,
    kind: WorkItem['kind'],
    ref: string,
    leftOut: string[] = [],
  ) => {
    await db.query(
      `INSERT INTO entity_work_items(entity_id,kind,ref,shared,basis,recorded_on,evidence)
       VALUES($1,$2,$3,true,'public_record','2026-12-29','Own site')`,
      [entityId, kind, ref],
    );
    for (const name of leftOut)
      await db.query(
        `INSERT INTO entity_work_left_out(entity_id,ref,repository,reason,recorded_on)
         VALUES($1,$2,$3,'Test','2026-12-29')`,
        [entityId, ref, name],
      );
  };
  const run = (at = now) => {
    vi.setSystemTime(at);
    return worker(store).process();
  };
  const held = async () =>
    (
      await db.query<{ held: string }[]>(
        `SELECT w.entity_id||' '||r.name AS held FROM entity_work_repositories w
         JOIN github_repositories r ON r.id=w.repository_id`,
      )
    )
      .map((row) => row.held)
      .sort();
  type Saved = {
    id: string;
    name: string;
    url: string;
    checked_at: Date;
    read_at: Date | null;
    missing_since: Date | null;
    weekly_commits: number[] | null;
  };
  const saved = async (id: string) =>
    (
      await db.query<Saved[]>('SELECT * FROM github_repositories WHERE id=$1', [
        id,
      ])
    )[0];

  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    store = new GithubActivityStore(db);
    await db.query(`CREATE SCHEMA ${schema}`);
    const r = db.createQueryRunner();
    await r.startTransaction();
    for (const migration of [
      FundingGroups1796175000000,
      EntityRegistry1796400000000,
      EntityReviewAudit1796421000000,
      EntityClaims1796422000000,
      EntityActionTies1796424700000,
      EntityMerges1796425500000,
      EntityWorkRecords1798452000000,
    ])
      await new migration().up(r);
    await new GithubRepositories1798509600000().up(r);
    const own = new RepositoryReach1798800000000();
    await own.up(r);
    await own.down(r);
    await own.up(r);
    await new GithubRepositoryWork1798848000000().up(r);
    await r.query(
      `WITH new AS (INSERT INTO entities(id,slug,kind)
         VALUES('ent_a','a','company'),('ent_b','b','company') RETURNING id,slug)
       INSERT INTO entity_slugs(entity_id,slug) SELECT id,slug FROM new`,
    );
    await r.commitTransaction();
    await r.release();
  }, 30_000);
  beforeEach(() =>
    db.query('TRUNCATE entity_work_items,github_repositories CASCADE'),
  );
  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.destroy();
  });

  it('saves what each entity holds, without forks and what it leaves out', async () => {
    github = [
      repo('R_1', 'TxPipe/dolos'),
      repo('R_2', 'TxPipe/oura'),
      repo('R_3', 'TxPipe/Tests'),
      repo('R_4', 'TxPipe/a-fork', { fork: true }),
      repo('R_5', 'pragma-org/amaru'),
      repo('R_6', 'someone/forked', { fork: true }),
    ];
    await hold('ent_a', 'github_organisation', 'txpipe', ['tests']);
    await hold('ent_a', 'github_repository', 'pragma-org/amaru');
    await hold('ent_a', 'github_repository', 'someone/forked');
    await hold('ent_b', 'github_repository', 'pragma-org/amaru');
    await hold('ent_b', 'github_repository', 'txpipe/tests');
    expect(await run()).toEqual({ read: 4, missing: 0, work: 0 });
    expect(await held()).toEqual([
      'ent_a TxPipe/dolos',
      'ent_a TxPipe/oura',
      'ent_a pragma-org/amaru',
      'ent_b TxPipe/Tests',
      'ent_b pragma-org/amaru',
    ]);
    expect(await saved('R_1')).toMatchObject({
      url: 'https://github.com/TxPipe/dolos',
      default_branch: 'trunk',
      language: 'Rust',
      read_at: now,
      last_commit_at: new Date('2026-12-28T10:00:00Z'),
      missing_since: null,
    });
    expect(
      await db.query<object[]>(
        `SELECT first_week::text,weekly_commits[52] AS now FROM github_repositories WHERE id='R_1'`,
      ),
    ).toEqual([{ first_week: '2026-01-05', now: 1 }]);
    expect(
      JSON.stringify(await db.query('SELECT * FROM github_repositories')),
    ).not.toContain('SECRET');
  });

  it('saves how many people contributed, and nothing that tells who', async () => {
    github = [
      repo('R_1', 'txpipe/dolos', { authors: [7654321], forks: 3 }),
      repo('R_2', 'txpipe/oura'),
    ];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await run();
    expect(await saved('R_1')).toMatchObject({ contributors: 1, forks: 3 });
    expect(await saved('R_2')).toMatchObject({ contributors: 0, forks: 0 });
    expect(JSON.stringify(await saved('R_1'))).not.toContain('7654321');
    // One request for each repository, as before.
    expect(activityReads()).toEqual(['R_1', 'R_2']);
  });

  it('drops a repository that is left out later, also under a new name', async () => {
    github = [repo('R_1', 'txpipe/dolos'), repo('R_2', 'txpipe/tests')];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await run();
    await db.query(
      `INSERT INTO entity_work_left_out(entity_id,ref,repository,reason,recorded_on)
       VALUES('ent_a','txpipe','tests','Test','2026-12-29')`,
    );
    github[1].name = 'txpipe/checks';
    github[1].formerly = ['txpipe/tests'];
    await run(later(24));
    expect(await held()).toEqual(['ent_a txpipe/dolos']);
    expect(await saved('R_2')).toBeUndefined();
  });

  it('drops a deleted repository that is left out later', async () => {
    github = [repo('R_1', 'txpipe/dolos'), repo('R_2', 'TxPipe/Tests')];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await run();
    github[1].gone = true;
    await run(later(24));
    expect(await held()).toContain('ent_a TxPipe/Tests');
    await db.query(
      `INSERT INTO entity_work_left_out(entity_id,ref,repository,reason,recorded_on)
       VALUES('ent_a','txpipe','tests','Test','2026-12-29')`,
    );
    await run(later(48));
    expect(await held()).toEqual(['ent_a txpipe/dolos']);
    expect(await saved('R_2')).toBeUndefined();
  });

  it('keeps the history of a renamed or moved repository under its new address', async () => {
    github = [
      repo('R_1', 'txpipe/dolos'),
      repo('R_2', 'txpipe/oura'),
      repo('R_3', 'old/tool'),
    ];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await hold('ent_a', 'github_repository', 'old/tool');
    await run();
    github[0].name = 'txpipe/dolos-node';
    github[1].name = 'elsewhere/oura';
    github[2].name = 'new/tool';
    github[2].formerly = ['old/tool'];
    // The new address is saved even when the activity cannot be read.
    intercept = (query) =>
      query.includes('history(') ? refused(502) : undefined;
    await expect(run(later(24))).rejects.toThrow('3 GitHub readings failed');
    expect(await held()).toEqual([
      'ent_a elsewhere/oura',
      'ent_a new/tool',
      'ent_a txpipe/dolos-node',
    ]);
    expect(await saved('R_3')).toMatchObject({
      url: 'https://github.com/new/tool',
      read_at: now,
      missing_since: null,
    });
    expect((await saved('R_3')).weekly_commits[51]).toBe(1);
  });

  it('keeps the figures of a deleted repository, marks it and reads the others', async () => {
    github = [repo('R_1', 'txpipe/dolos'), repo('R_2', 'txpipe/oura')];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await hold('ent_b', 'github_repository', 'never/existed');
    await run();
    github[0] = { ...github[0], gone: true };
    logged.warn.mockClear();
    expect(await run(later(24))).toEqual({ read: 1, missing: 1, work: 0 });
    // A name in the catalogue that GitHub does not know.
    expect(logged.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('nothing public under never/existed.'),
    );
    await run(later(48));
    const gone = await saved('R_1');
    expect(gone).toMatchObject({ missing_since: later(24), read_at: now });
    expect(gone.weekly_commits[51]).toBe(1);
    expect(await saved('R_2')).toMatchObject({ read_at: later(48) });
    expect(await held()).toContain('ent_a txpipe/dolos');

    github[0] = { ...github[0], gone: false };
    await run(later(72));
    expect(await saved('R_1')).toMatchObject({
      missing_since: null,
      read_at: later(72),
    });
  });

  it('reads the others when one repository or organisation fails, and a retry reads only the rest', async () => {
    github = [
      repo('R_1', 'txpipe/dolos'),
      repo('R_2', 'txpipe/oura'),
      repo('R_3', 'other/app'),
    ];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await hold('ent_a', 'github_organisation', 'other');
    await run();
    const before = await saved('R_1');
    intercept = (_query, { id, owner }) => {
      if (id === 'R_1') return refused(502);
      if (owner !== 'other') return undefined;
      return Response.json({
        data: { repositoryOwner: null },
        errors: [
          { type: 'FORBIDDEN', path: ['repositoryOwner'], message: 'No' },
        ],
      });
    };
    await expect(run(later(24))).rejects.toThrow('2 GitHub readings failed');
    expect(logged.error).toHaveBeenCalledOnce();
    expect(await saved('R_1')).toEqual({ ...before, checked_at: later(24) });
    expect(await saved('R_2')).toMatchObject({ read_at: later(24) });
    expect(await saved('R_3')).toMatchObject({
      read_at: later(24),
      missing_since: null,
    });

    intercept = () => undefined;
    fetchMock.mockClear();
    expect(await run(later(25))).toEqual({ read: 1, missing: 0, work: 0 });
    expect(activityReads()).toEqual(['R_1']);
  });

  it('saves the others when one item or reading cannot be saved', async () => {
    github = [
      repo('R_1', 'txpipe/dolos', { description: 'a\0b' }),
      repo('R_2', 'txpipe/oura'),
      repo('R_3', 'other/app'),
    ];
    await hold('ent_a', 'github_organisation', 'other');
    await hold('ent_a', 'github_organisation', 'txpipe');
    const save = store.saveRepositories.bind(store);
    vi.spyOn(store, 'saveRepositories').mockImplementation((item, ...rest) =>
      item.ref === 'other'
        ? Promise.reject(new Error('Not saved'))
        : save(item, ...rest),
    );
    await expect(run()).rejects.toThrow(
      /^2 GitHub readings failed.*other: Not saved; txpipe\/dolos: /,
    );
    expect(await saved('R_1')).toMatchObject({ read_at: null });
    expect(await saved('R_2')).toMatchObject({ read_at: now });
  });

  it('names every failure in the log, also when the limit ends the run', async () => {
    github = [1, 2, 3, 4, 5, 6, 7].map((n) => repo(`R_${n}`, `txpipe/r${n}`));
    await hold('ent_a', 'github_organisation', 'txpipe');
    intercept = (query) =>
      query.includes('history(') ? refused(502) : undefined;
    await expect(run()).rejects.toThrow('7 GitHub readings failed');
    expect(logged.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('txpipe/r7: GitHub answered 502'),
    );

    intercept = (_query, { id }) =>
      id === 'R_1' ? refused(502) : id === 'R_2' ? refused(429) : undefined;
    expect(await run(later(24))).toMatchObject({ stopped: 'limit' });
    expect(logged.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('txpipe/r1: GitHub answered 502'),
    );
  });

  it.each([
    [
      'a request to slow down that is not a 403',
      () =>
        Response.json({
          errors: [{ message: 'You have exceeded a secondary rate limit.' }],
        }),
    ],
    [
      'its hourly limit by another name',
      () => Response.json({ errors: [{ type: 'RATE_LIMIT', message: 'x' }] }),
    ],
    [
      'its hourly limit',
      () =>
        Response.json({
          data: null,
          errors: [{ type: 'RATE_LIMITED', message: 'Limit' }],
        }),
    ],
    [
      'a 403 with nothing left',
      () => refused(403, { 'x-ratelimit-remaining': '0' }),
    ],
    [
      'a request to slow down',
      () => refused(403, {}, 'You have exceeded a secondary rate limit'),
    ],
    ['too many requests', () => refused(429)],
  ])(
    'stops cleanly at %s and goes on in the next run',
    async (_name, limit) => {
      github = [1, 2, 3].map((n) => repo(`R_${n}`, `txpipe/r${n}`));
      await hold('ent_a', 'github_organisation', 'txpipe');
      intercept = (_query, { id }) => (id === 'R_2' ? limit() : undefined);
      expect(await run()).toEqual({
        read: 1,
        missing: 0,
        work: 0,
        stopped: 'limit',
      });
      expect(activityReads()).toEqual(['R_1', 'R_2']);
      expect(logged.warn).toHaveBeenCalledOnce();
      expect(logged.error).not.toHaveBeenCalled();

      intercept = () => undefined;
      fetchMock.mockClear();
      expect(await run(later(24))).toEqual({ read: 3, missing: 0, work: 0 });
      expect(activityReads()).toEqual(['R_2', 'R_3', 'R_1']);
    },
  );

  describe('an older run that ends after a newer one', () => {
    /** Starts a newer run while GitHub is answering the older one's request about `query`. */
    const overlap = async (query: string, newerSees: Fixture[]) => {
      const olderSees = github;
      const all = () =>
        db.query<Saved[]>('SELECT * FROM github_repositories ORDER BY id');
      let newer: Saved[] | undefined;
      let started = false;
      const answer = fetchMock.getMockImplementation();
      vi.stubGlobal('fetch', async (address: string, options: RequestInit) => {
        const older = await answer(address, options);
        if (!started && (options.body as string).includes(query)) {
          started = true;
          github = newerSees;
          await run(later(48));
          newer = await all();
          github = olderSees;
        }
        return older;
      });
      await run(later(24));
      expect(newer?.[0].checked_at).toEqual(later(48));
      expect(await all()).toEqual(newer);
    };
    beforeEach(async () => {
      github = [repo('R_1', 'txpipe/dolos')];
      await hold('ent_a', 'github_organisation', 'txpipe');
      await run();
    });

    it('does not undo a new address', () =>
      overlap('repositoryOwner', [repo('R_1', 'txpipe/renamed')]));
    it('does not bring back a deleted repository', () =>
      overlap('repositoryOwner', [
        repo('R_1', 'txpipe/dolos', { gone: true }),
      ]));
    it('does not undo newer activity', () =>
      overlap('history(', [repo('R_1', 'txpipe/dolos', { commits: [] })]));
    it('does not mark a repository that is back as missing', async () => {
      const back = github;
      github = [repo('R_1', 'txpipe/dolos', { gone: true })];
      await overlap('node(id', back);
    });
  });

  it('follows an entity that is merged into another', async () => {
    github = [repo('R_1', 'txpipe/dolos')];
    await hold('ent_a', 'github_organisation', 'txpipe');
    await run();
    await db.query(
      `UPDATE entity_work_items SET entity_id='ent_b' WHERE entity_id='ent_a'`,
    );
    expect(await held()).toEqual(['ent_b txpipe/dolos']);
  });

  describe('the work behind an enacted withdrawal (#980)', () => {
    const action = (letter: string) => `${letter.repeat(64)}#0`;
    const link = (ref: string, awardId: string, kind = 'github_repository') =>
      db.query(
        `INSERT INTO entity_work_links(entity_id,kind,ref,network,award_source,award_id,status,basis,recorded_on,evidence)
         VALUES('ent_a',$1,$2,'mainnet','cardano_treasury',$3,'suggested','public_record','2026-12-29','Its document')`,
        [kind, ref, awardId],
      );
    const work = (id = 'R_1') =>
      db.query<{ read_at: Date; first_day: string; items: string[] | null }[]>(
        `SELECT read_at,first_day::text,cardinality(daily_commits) AS days,
           (SELECT array_agg(title ORDER BY title) FROM github_work_items i WHERE i.repository_id=w.repository_id) AS items
         FROM github_repository_work w WHERE repository_id=$1`,
        [id],
      );
    /** Repositories whose issues were asked for. */
    const workReads = () =>
      fetchMock.mock.calls
        .map(([, { body }]) => body as string)
        .filter((body) => body.includes('issues('))
        .map(
          (body) =>
            (JSON.parse(body) as { variables: { id: string } }).variables.id,
        );

    beforeEach(async () => {
      github = [
        repo('R_1', 'io/leios', {
          work: [{ number: 1, state: 'open', updated: '2026-12-20T00:00:00Z' }],
        }),
        repo('R_2', 'io/node'),
      ];
      await hold('ent_a', 'github_organisation', 'io');
      await hold('ent_a', 'github_repository', 'io/leios');
      const known = {
        [action('a')]: {
          governance_type: 'treasury_withdrawals',
          enacted_epoch: 600,
        },
        [action('b')]: {
          governance_type: 'treasury_withdrawals',
          enacted_epoch: 500,
        },
        [action('c')]: {
          governance_type: 'treasury_withdrawals',
          enacted_epoch: null,
        },
        [action('d')]: {
          governance_type: 'hard_fork_initiation',
          enacted_epoch: 600,
        },
      };
      gateway.byIds.mockImplementation((refs) =>
        Promise.resolve(
          new Map(
            refs.flatMap((ref) =>
              known[ref] ? [[ref, known[ref] as never] as const] : [],
            ),
          ),
        ),
      );
      gateway.epochBounds.mockResolvedValue(
        new Map([
          [600, { start: '2026-12-09T21:44:51Z', end: '' }],
          [500, { start: '2024-03-01T21:44:51Z', end: '' }],
        ]),
      );
    });

    it('reads a repository linked by name to one, and no other', async () => {
      await link('io/leios', action('a'));
      await link('io', action('a'), 'github_organisation');
      expect(await run()).toEqual({ read: 2, missing: 0, work: 1 });
      expect(workReads()).toEqual(['R_1']);
      expect(await work()).toEqual([
        { read_at: now, first_day: '2026-12-09', days: 21, items: ['Item 1'] },
      ]);
    });

    it('says how much was read when the limit ends the run here', async () => {
      await hold('ent_a', 'github_repository', 'io/node');
      await link('io/leios', action('a'));
      await link('io/node', action('a'));
      intercept = (query, { id }) =>
        query.includes('issues(') && id === 'R_2' ? refused(429) : undefined;
      expect(await run()).toEqual({
        read: 0,
        missing: 0,
        work: 1,
        stopped: 'limit',
      });
      expect(logged.warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(
          'the activity of 0 repositories and the work of 1',
        ),
      );
    });

    it.each([
      ['is still open', 'c'],
      ['is not a withdrawal', 'd'],
      ['the chain does not know', 'e'],
    ])('reads nothing for an action that %s', async (_name, letter) => {
      await link('io/leios', action(letter));
      await run();
      expect(workReads()).toEqual([]);
    });

    it('goes back to the earliest action, and two years at most', async () => {
      await link('io/leios', action('a'));
      await run();
      await link('io/leios', action('b'));
      // Read an hour ago, but not far enough back for the second action.
      await run(later(1));
      expect(await work()).toMatchObject([
        { read_at: later(1), first_day: '2024-12-29' },
      ]);
      fetchMock.mockClear();
      await run(later(2));
      expect(workReads()).toEqual([]);
    });

    it('replaces what it read before, and keeps it when a reading fails', async () => {
      await link('io/leios', action('a'));
      await run();
      intercept = (query) =>
        query.includes('issues(') ? refused(502) : undefined;
      await expect(run(later(24))).rejects.toThrow(
        'issues and pull requests of io/leios: GitHub answered 502',
      );
      expect(await work()).toMatchObject([{ read_at: now, items: ['Item 1'] }]);
      // The year of activity does not depend on it.
      expect(await saved('R_1')).toMatchObject({ read_at: later(24) });

      intercept = () => undefined;
      github[0].work = [
        { number: 2, state: 'merged', at: '2026-12-30T01:00:00Z' },
      ];
      await run(later(48));
      expect(await work()).toMatchObject([
        { read_at: later(48), items: ['Item 2'] },
      ]);
    });

    it('keeps the last copy when the chain cannot be read, and reads the activity', async () => {
      await link('io/leios', action('a'));
      await run();
      gateway.byIds.mockRejectedValueOnce(new Error('No gateway'));
      await expect(run(later(24))).rejects.toThrow('No gateway');
      gateway.epochBounds.mockResolvedValueOnce(new Map());
      await expect(run(later(48))).rejects.toThrow('no date for epoch 600');
      expect(await work()).toMatchObject([{ read_at: now }]);
      expect(await saved('R_1')).toMatchObject({ read_at: later(48) });
    });

    it('never lets an older run replace a newer one', async () => {
      await link('io/leios', action('a'));
      await run(later(24));
      const newer = await work();
      await store.saveWork(
        'R_1',
        { dailyCommits: [9], items: [] },
        '2026-12-09',
        now,
      );
      expect(await work()).toEqual(newer);
    });

    it('forgets the work when the link is removed', async () => {
      await link('io/leios', action('a'));
      await run();
      await db.query('DELETE FROM entity_work_links');
      await run(later(1));
      expect(await work()).toEqual([]);
    });
  });
});
