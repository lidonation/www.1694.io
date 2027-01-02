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
import { RepositoryReach1798800000000 } from '../../../backend/src/migrations/1798800000000-RepositoryReach';
import { EcosystemsSource, type Package } from './ecosystems.source';
import { ownPackages } from './own-packages';
import { RepositoryUsageStore } from './repository-usage.store';
import { RepositoryUsageWorker } from './repository-usage.worker';

const now = new Date('2027-01-05T10:50:00Z');
const later = (hours: number) => new Date(now.valueOf() + hours * 3_600_000);

type Fixture = {
  ecosystem: string;
  name: string;
  /** `owner/name` in the package's own record. */
  of?: string;
  /** What the source last had for it. */
  lastKnown?: string;
  by?: string[];
  status?: string;
  synced?: string;
  usedBy?: User[];
};
type User = { name: string; stars?: number; fork?: boolean };

let packages: Fixture[];
/** Answers instead of the source when it returns something. */
let intercept: (url: URL) => Response | undefined;
const pageOf = <T>(rows: T[], { searchParams }: URL) => {
  const size = Number(searchParams.get('per_page'));
  const from = (Number(searchParams.get('page')) - 1) * size;
  return Response.json(rows.slice(from, from + size));
};
const rowOf = (one: Fixture) => ({
  ecosystem: one.ecosystem,
  name: one.name,
  status: one.status ?? null,
  repository_url: one.of ? `https://github.com/${one.of}` : '',
  repo_metadata: { full_name: one.lastKnown ?? one.of },
  dependent_repos_count: one.usedBy?.length ?? 0,
  last_synced_at: one.synced ?? '2026-12-30T00:00:00.000Z',
  maintainers: (one.by ?? []).map((login) => ({
    login,
    name: 'Real Name',
    email: 'person@example.test',
  })),
});
const fetchMock = vi.fn((address: string, options: RequestInit) => {
  const url = new URL(address);
  const instead = intercept(url);
  if (instead) return Promise.resolve(instead);
  const named = (wanted: string[]) =>
    packages
      .map(rowOf)
      .filter(({ repository_url }) =>
        wanted.some((w) => w.toLowerCase() === repository_url.toLowerCase()),
      );
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith('/bulk_lookup')) {
    const { repository_urls } = JSON.parse(options.body as string) as {
      repository_urls: string[];
    };
    // They cut the answer off there, without a word.
    return Promise.resolve(
      Response.json(named(repository_urls).slice(0, 1000)),
    );
  }
  if (path.endsWith('/lookup'))
    return Promise.resolve(
      pageOf(named([url.searchParams.get('repository_url')]), url),
    );
  const scope = /namespaces\/(.+)\/packages$/.exec(path)?.[1];
  if (scope)
    return Promise.resolve(
      pageOf(
        packages.filter(({ name }) => name.startsWith(`@${scope}/`)).map(rowOf),
        url,
      ),
    );
  const [, ecosystem, name] =
    /usage\/([^/]+)\/(.+)\/dependent_repositories$/.exec(path);
  const users =
    packages.find((one) => one.ecosystem === ecosystem && one.name === name)
      ?.usedBy ?? [];
  return Promise.resolve(
    pageOf(
      users.map((user) => ({
        full_name: user.name,
        html_url: `https://github.com/${user.name}`,
        fork: user.fork ?? false,
        stargazers_count: user.stars ?? 0,
      })),
      url,
    ),
  );
});
const asked = (part: string) =>
  fetchMock.mock.calls.filter(([address]) => address.includes(part)).length;
const users = (count: number, prefix = 'org'): User[] =>
  Array.from({ length: count }, (_, i) => ({ name: `${prefix}${i}/app` }));

const logged = { error: vi.fn() };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  logged.error = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
  packages = [];
  intercept = () => undefined;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a project's own packages", () => {
  const own = (
    name: string,
    fixtures: Omit<Fixture, 'of'>[],
    language = 'TypeScript',
  ) =>
    ownPackages(
      fixtures.map(
        ({ ecosystem, name, by = [], status = null }) =>
          ({ ecosystem, name, maintainers: by, status }) as Package,
      ),
      { name, url: `https://github.com/${name}`, language },
    ).map((one) => one.name);

  // The names and publishers ecosyste.ms had for these repositories on 1 January 2027.
  it('leaves out personal copies that name the repository', () => {
    expect(
      own('MeshJS/mesh', [
        { ecosystem: 'npm', name: 'meshjs', by: ['abdelkrimdev', 'sidan-lab'] },
        { ecosystem: 'npm', name: 'create-mesh-app', by: ['abdelkrimdev'] },
        { ecosystem: 'npm', name: '@meshsdk/contracts', by: ['sidan-lab'] },
        { ecosystem: 'npm', name: 'winter-mesh-lib', by: ['zengate_dev'] },
        { ecosystem: 'npm', name: '@jmaganmeshsdk/core', by: ['jmaganvalero'] },
      ]),
    ).toEqual(['meshjs', 'create-mesh-app', '@meshsdk/contracts']);
  });

  it("prefers the owner's scope to a copy with the repository's name", () => {
    expect(
      own('Emurgo/cardano-serialization-lib', [
        { ecosystem: 'npm', name: '@emurgo/csl-nodejs', by: ['vsubhuman'] },
        { ecosystem: 'npm', name: 'cardano-serialization-lib', by: ['pyropy'] },
        { ecosystem: 'cargo', name: 'cardano-serialization-lib', by: ['lis'] },
        { ecosystem: 'maven', name: 'org.webjars.npm:emurgo__csl' },
      ]),
    ).toEqual(['@emurgo/csl-nodejs', 'cardano-serialization-lib']);
  });

  it('finds the other packages of a publisher, a login and a Maven group', () => {
    expect(
      own('txpipe/pallas', [
        { ecosystem: 'cargo', name: 'pallas-codec', by: ['scarmuega'] },
        { ecosystem: 'cargo', name: 'pallas', by: ['scarmuega'] },
        { ecosystem: 'cargo', name: 'pallas-fork', by: ['someone'] },
      ]),
    ).toEqual(['pallas-codec', 'pallas']);
    expect(
      own('Anastasia-Labs/lucid-evolution', [
        { ecosystem: 'npm', name: '@lucid/cml', by: ['anastasia-labs'] },
        { ecosystem: 'npm', name: '@hadelive/lucid', by: ['hadelive'] },
      ]),
    ).toEqual(['@lucid/cml']);
    expect(
      own('bloxbean/cardano-client-lib', [
        { ecosystem: 'maven', name: 'com.bloxbean.cardano:cardano-client-lib' },
        { ecosystem: 'maven', name: 'com.other:cardano-client-lib' },
      ]),
    ).toEqual(['com.bloxbean.cardano:cardano-client-lib']);
  });

  it('counts a Go module only for a repository in Go, and no copy or removed package', () => {
    const module = { ecosystem: 'go', name: 'github.com/blinklabs-io/adder' };
    expect(own('blinklabs-io/adder', [module], 'Go')).toHaveLength(1);
    expect(own('blinklabs-io/adder', [module], 'HTML')).toEqual([]);
    expect(
      own('a/b', [{ ecosystem: 'go', name: 'github.com/a/bc' }], 'Go'),
    ).toEqual([]);
    expect(
      own('aiken-lang/aiken', [
        { ecosystem: 'homebrew', name: 'aiken' },
        { ecosystem: 'cargo', name: 'aiken', status: 'removed' },
        { ecosystem: 'npm', name: 'aiken', status: 'unpublished' },
      ]),
    ).toEqual([]);
  });

  it('counts a deprecated package, which others still use', () => {
    expect(
      own('a/lib', [{ ecosystem: 'npm', name: 'lib', status: 'deprecated' }]),
    ).toEqual(['lib']);
  });
});

describe('who uses a project', () => {
  const project = {
    name: 'MeshJS/mesh',
    url: 'https://github.com/MeshJS/mesh',
    language: 'TypeScript',
  };
  const usage = () => new EcosystemsSource().usage(project);

  it('counts a project once over several packages, without forks and copies', async () => {
    packages = [
      {
        ecosystem: 'npm',
        name: 'meshjs',
        of: 'meshjs/mesh',
        by: ['sidan'],
        synced: '2026-12-27T05:00:00.000Z',
        usedBy: [{ name: 'a/app', stars: 5 }, { name: 'b/app' }],
      },
      {
        ecosystem: 'npm',
        name: '@meshsdk/contracts',
        of: 'MeshJS/mesh',
        by: ['sidan'],
        usedBy: [
          { name: 'A/App', stars: 5 },
          { name: 'c/f', fork: true },
        ],
      },
      {
        ecosystem: 'npm',
        name: '@copy/core',
        of: 'MeshJS/mesh',
        by: ['x'],
        usedBy: [{ name: 'd/app' }],
      },
    ];
    const read = await usage();
    expect(read).toMatchObject({
      packages: 2,
      figuresFrom: '2026-12-27T05:00:00.000Z',
      complete: true,
    });
    expect(read.dependents.map(({ url }) => url.toLowerCase())).toEqual([
      'https://github.com/a/app',
      'https://github.com/b/app',
    ]);
    expect(asked('file_kind=manifest&fork=false')).toBe(2);
  });

  it("finds a package in the project's scope that no longer names the repository", async () => {
    packages = [
      { ecosystem: 'npm', name: 'meshjs', of: 'MeshJS/mesh', by: ['sidan'] },
      {
        ecosystem: 'npm',
        name: '@meshsdk/contracts',
        of: 'MeshJS/mesh',
        by: ['sidan'],
      },
      {
        ecosystem: 'npm',
        name: '@meshsdk/core',
        lastKnown: 'MeshJS/mesh',
        usedBy: [{ name: 'a/app' }],
      },
      { ecosystem: 'npm', name: '@meshsdk/ai', lastKnown: 'MeshJS/Mesh-AI' },
      { ecosystem: 'npm', name: '@meshsdk/x402', of: 'MeshJS/x402' },
    ];
    expect(await usage()).toMatchObject({
      packages: 3,
      dependents: [{ name: 'a/app' }],
    });
  });

  it('reads a package that the source knows no user of as unused', async () => {
    packages = [
      {
        ecosystem: 'npm',
        name: 'meshjs',
        of: 'MeshJS/mesh',
        usedBy: users(1),
      },
    ];
    intercept = ({ pathname }) =>
      pathname.includes('/usage/')
        ? Response.json({ error: 'not found' }, { status: 404 })
        : undefined;
    expect(await usage()).toMatchObject({ packages: 1, dependents: [] });
  });

  it('says when it did not read every user', async () => {
    packages = [
      {
        ecosystem: 'npm',
        name: 'meshjs',
        of: 'MeshJS/mesh',
        usedBy: users(501),
      },
    ];
    const read = await usage();
    expect(read.complete).toBe(false);
    expect(read.dependents).toHaveLength(500);
  });

  it('says so when the project has more packages than it read', async () => {
    packages = Array.from({ length: 501 }, (_, i) => ({
      ecosystem: 'npm',
      name: `@meshjs/p${i}`,
      of: 'MeshJS/mesh',
      usedBy: i ? [] : users(1),
    }));
    expect(await usage()).toMatchObject({ packages: 500, complete: false });
  });

  it('finds the packages of every project when the answer for all of them is cut off', async () => {
    const quiet = {
      ...project,
      name: 'a/quiet',
      url: 'https://github.com/a/quiet',
    };
    const many = {
      ...project,
      name: 'a/many',
      url: 'https://github.com/a/many',
    };
    packages = [
      ...Array.from({ length: 1000 }, (_, i) => ({
        ecosystem: 'npm',
        name: `many-${i}`,
        of: many.name,
      })),
      { ecosystem: 'npm', name: 'meshjs', of: project.name },
    ];
    expect(
      await new EcosystemsSource().withPackages([many, quiet, project]),
    ).toEqual(new Set([many, project]));
  });

  it('takes no more than its share of a run', async () => {
    packages = Array.from({ length: 20 }, (_, i) => ({
      ecosystem: 'npm',
      name: `@meshjs/p${i}`,
      of: 'MeshJS/mesh',
      usedBy: users(600, `p${i}-`),
    }));
    expect((await usage()).complete).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(60);
  });
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('the reading of usage (#955, Postgres)', () => {
  const schema = `usage_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let store: RepositoryUsageStore;

  const repository = (id: string, name: string, more: object = {}) => {
    const row = {
      language: 'Rust',
      read_at: now,
      missing_since: null,
      ...more,
    };
    return db.query(
      `INSERT INTO github_repositories(id,name,url,language,read_at,missing_since)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [
        id,
        name,
        `https://github.com/${name}`,
        row.language,
        row.read_at,
        row.missing_since,
      ],
    );
  };
  const crate = (name: string, usedBy: User[]): Fixture => ({
    ecosystem: 'cargo',
    name: name.split('/')[1],
    of: name,
    usedBy,
  });
  const run = (at = now) => {
    vi.setSystemTime(at);
    return new RepositoryUsageWorker(store).process();
  };
  type Row = {
    id: string;
    read_at: Date | null;
    packages: number | null;
    complete: boolean | null;
    users: string[];
  };
  const saved = async () =>
    Object.fromEntries(
      (
        await db.query<Row[]>(
          `SELECT repository_id AS id,read_at,packages,complete,
             ARRAY(SELECT d.name FROM repository_dependents d WHERE d.repository_id=u.repository_id ORDER BY 1) AS users
           FROM repository_usage u`,
        )
      ).map((row) => [row.id, row]),
    );

  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    store = new RepositoryUsageStore(db);
    await db.query(`CREATE SCHEMA ${schema};
      CREATE TABLE github_repositories(id text PRIMARY KEY,name text,url text,language text,read_at timestamptz,missing_since timestamptz)`);
    const r = db.createQueryRunner();
    await new RepositoryReach1798800000000().up(r);
    await r.release();
  });
  beforeEach(() => db.query('TRUNCATE github_repositories CASCADE'));
  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.destroy();
  });

  it('tells a project without a package from one that nobody uses', async () => {
    await repository('R_1', 'txpipe/pallas');
    await repository('R_2', 'txpipe/website');
    await repository('R_3', 'txpipe/quiet');
    await repository('R_4', 'txpipe/unread', { read_at: null });
    await repository('R_5', 'txpipe/gone', { missing_since: now });
    packages = [
      crate('txpipe/pallas', [{ name: 'a/app', stars: 3 }]),
      crate('txpipe/quiet', []),
    ];
    expect(await run()).toEqual({ read: 3, withPackages: 2 });
    expect(await saved()).toMatchObject({
      R_1: { packages: 1, complete: true, users: ['a/app'] },
      R_2: { packages: 0, users: [] },
      R_3: { packages: 1, users: [] },
    });
    expect(Object.keys(await saved())).toHaveLength(3);
    // One request for the three, and none about the one without a package.
    expect(asked('/bulk_lookup')).toBe(1);
    expect(asked('website')).toBe(0);
  });

  it('reads each repository once a week, and replaces who uses it', async () => {
    await repository('R_1', 'txpipe/pallas');
    packages = [crate('txpipe/pallas', [{ name: 'a/app' }])];
    await run();
    expect(await run(later(24))).toEqual({ read: 0, withPackages: 0 });
    packages = [crate('txpipe/pallas', [{ name: 'b/app' }])];
    expect(await run(later(7 * 24))).toMatchObject({ read: 1 });
    expect((await saved()).R_1.users).toEqual(['b/app']);
  });

  it('keeps the last copy of one that fails, reads the others, and tries it again the next day', async () => {
    await repository('R_1', 'txpipe/broken');
    await repository('R_2', 'txpipe/pallas');
    packages = [
      crate('txpipe/broken', [{ name: 'a/app' }]),
      crate('txpipe/pallas', [{ name: 'b/app' }]),
    ];
    await run();
    intercept = ({ pathname }) =>
      pathname.includes('/broken/')
        ? new Response('', { status: 500 })
        : undefined;
    const week = 7 * 24;
    await expect(run(later(week))).rejects.toThrow(
      'txpipe/broken: ecosyste.ms answered 500',
    );
    expect(logged.error).toHaveBeenCalledOnce();
    expect(await saved()).toMatchObject({
      R_1: { read_at: now, packages: 1, users: ['a/app'] },
      R_2: { read_at: later(week) },
    });
    expect(await run(later(week + 1))).toMatchObject({ read: 0 });
    intercept = () => undefined;
    expect(await run(later(week + 21))).toMatchObject({ read: 1 });
  });

  it('refuses a reply in another form and keeps the last copy', async () => {
    await repository('R_1', 'txpipe/pallas');
    packages = [crate('txpipe/pallas', [{ name: 'a/app' }])];
    await run();
    intercept = ({ pathname }) =>
      pathname.includes('/usage/')
        ? Response.json([{ full_name: 'x/y', html_url: 'javascript:alert(1)' }])
        : undefined;
    await expect(run(later(7 * 24))).rejects.toThrow('unexpected shape');
    expect((await saved()).R_1.users).toEqual(['a/app']);
  });

  it('ends quietly at the limit, and the next run goes on', async () => {
    await repository('R_1', 'txpipe/one');
    await repository('R_2', 'txpipe/two');
    packages = [
      crate('txpipe/one', [{ name: 'a/app' }]),
      crate('txpipe/two', [{ name: 'b/app' }]),
    ];
    intercept = ({ pathname }) =>
      pathname.includes('/two/')
        ? new Response('', { status: 429 })
        : undefined;
    expect(await run()).toEqual({ read: 1, withPackages: 1, stopped: 'limit' });
    expect(logged.error).not.toHaveBeenCalled();
    expect(Object.keys(await saved())).toEqual(['R_1']);
    intercept = () => undefined;
    expect(await run(later(1))).toEqual({ read: 1, withPackages: 1 });
  });

  it('fails when it is refused before it read anything, as with a blocked client', async () => {
    await repository('R_1', 'txpipe/pallas');
    intercept = () =>
      Response.json({ error_msg: 'User-Agent blocked.' }, { status: 429 });
    await expect(run()).rejects.toThrow('User-Agent blocked.');
    expect(logged.error).toHaveBeenCalledOnce();
    expect(await saved()).toEqual({});
    // They refuse the default name of an HTTP client.
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      'user-agent': expect.stringMatching(/^package-usage-reader/) as string,
    });
  });

  it('stops by itself before the hourly limit', async () => {
    for (let i = 0; i < 100; i++) await repository(`R_${i}`, `org/lib${i}`);
    packages = Array.from({ length: 100 }, (_, i) =>
      crate(`org/lib${i}`, users(150)),
    );
    expect(await run()).toMatchObject({ stopped: 'limit' });
    expect(fetchMock).toHaveBeenCalledTimes(250);
  });

  it('gives up after three failures in a row, and leaves the rest for the next run', async () => {
    for (let i = 0; i < 5; i++) await repository(`R_${i}`, `org/lib${i}`);
    packages = Array.from({ length: 5 }, (_, i) => crate(`org/lib${i}`, []));
    intercept = ({ pathname }) =>
      pathname.endsWith('/lookup')
        ? new Response('', { status: 503 })
        : undefined;
    await expect(run()).rejects.toThrow('3 readings');
    intercept = () => undefined;
    expect(await run(later(1))).toMatchObject({ read: 2 });
  });

  it('gives up too when repositories without a package lie between the failures', async () => {
    for (let i = 0; i < 10; i++) await repository(`R_${i}`, `org/lib${i}`);
    packages = [0, 2, 4, 6, 8].map((i) => crate(`org/lib${i}`, []));
    intercept = ({ pathname }) =>
      pathname.endsWith('/lookup')
        ? new Response('', { status: 503 })
        : undefined;
    await expect(run()).rejects.toThrow('3 readings');
    expect(asked('/packages/lookup')).toBe(3);
  });

  it('does not let an older run undo a newer one', async () => {
    await repository('R_1', 'txpipe/pallas');
    const usage = (name: string) => ({
      packages: 1,
      figuresFrom: now.toISOString(),
      complete: true,
      dependents: [{ name, url: `https://github.com/${name}`, stars: 0 }],
    });
    await store.save('R_1', usage('new/app'), later(1));
    await store.save('R_1', usage('old/app'), now);
    expect((await saved()).R_1.users).toEqual(['new/app']);
    // One that lost its last entity during the run is no error.
    await store.save('R_gone', usage('a/app'), now);
  });
});
