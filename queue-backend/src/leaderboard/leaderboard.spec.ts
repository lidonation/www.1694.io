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
import { AppLeaderboard1798570800000 } from '../../../backend/src/migrations/1798570800000-AppLeaderboard';
import month from './fixtures/tx-stats-2026-12-20.json';
import year from './fixtures/tx-stats-73epochs-2026-12-20.json';
import { parseStats, type Snapshot } from './leaderboard.source';
import { LeaderboardStore } from './leaderboard.store';
import { LeaderboardWorker } from './leaderboard.worker';

const now = new Date('2026-12-30T04:35:00Z');
const later = (hours: number) => new Date(now.valueOf() + hours * 3_600_000);

/** What each file answers. A test may replace one. */
let files: Record<string, () => Response>;
const fetchMock = vi.fn((address: string, _options: RequestInit) =>
  Promise.resolve(files[address.split('/').pop()]()),
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(Logger.prototype, 'error').mockReturnValue();
  files = {
    'tx-stats.json': () => Response.json(month),
    'tx-stats-73epochs.json': () => Response.json(year),
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const app = (label: string, txCount: number) => ({
  label,
  displayName: label.toUpperCase(),
  txCount,
});
const standard = (label: number, txCount: number, verified = true) => ({
  label,
  txCount,
  verified,
});
const file = (more: object = {}) => ({
  metadata: month.metadata,
  appStats: [app('dex', 50), app('game', 20)],
  metadataLabelStats: [],
  ...more,
});
const figuresOf = ({ apps }: Snapshot, label: string) =>
  apps.find((found) => found.label === label);

describe('the leaderboard files', () => {
  it('give the figures cardano.org showed on 20 December 2026', () => {
    const days30 = parseStats(month, 30, now);
    expect(days30.generatedOn).toBe('2026-12-20');
    expect(days30.apps).toHaveLength(49);
    expect(figuresOf(days30, 'minswap')).toEqual({
      label: 'minswap',
      name: 'Minswap',
      transactions: 144_392,
      rank: 1,
    });
    expect(figuresOf(days30, 'sundaeswap')).toMatchObject({
      transactions: 49_192,
      rank: 2,
    });
    expect(figuresOf(parseStats(year, 365, now), 'sundaeswap')).toMatchObject({
      transactions: 384_386,
      rank: 4,
    });
  });

  it('rank apps together with the standards that the page lists', () => {
    const { apps } = parseStats(
      file({
        appStats: [app('dex', 50), app('tied', 30), app('game', 20)],
        metadataLabelStats: [
          standard(674, 900), // Messages, hidden on the page.
          standard(1, 800, false),
          standard(61284, 40), // Three labels of one standard: one row.
          standard(61285, 39),
          standard(61286, 38),
          standard(721, 30), // An app goes before a standard with the same count.
        ],
      }),
      30,
      now,
    );
    expect(apps.map(({ label, rank }) => [label, rank])).toEqual([
      ['dex', 1],
      ['tied', 3],
      ['game', 5],
    ]);
  });

  it.each([
    ['has no apps', file({ appStats: [] })],
    ['has no standards', file({ metadataLabelStats: undefined })],
    ['lists an app twice', file({ appStats: [app('dex', 2), app('dex', 1)] })],
    ['has a count of nothing', file({ appStats: [app('dex', 0)] })],
    [
      'renames a field',
      file({ appStats: [{ label: 'dex', displayName: 'Dex', count: 5 }] }),
    ],
    ['covers another period', { ...year }],
    [
      'is dated in the future',
      file({ metadata: { ...month.metadata, generated: '2027-12-20' } }),
    ],
  ])('are refused when one %s', (_name, value) => {
    expect(() => parseStats(value, 30, now)).toThrow();
  });
});

it('queues one run at boot', async () => {
  const add = vi.fn();
  await new LeaderboardWorker({} as never, { add } as never).onModuleInit();
  expect(add).toHaveBeenCalledWith(
    'app-leaderboard-job',
    {},
    expect.objectContaining({ deduplication: { id: 'app-leaderboard-boot' } }),
  );
});

it('names the reason when cardano.org cannot be reached', async () => {
  files['tx-stats.json'] = () => {
    throw new TypeError('fetch failed', {
      cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }),
    });
  };
  const save = vi.fn();
  await expect(
    new LeaderboardWorker({ save } as never, {} as never).process(),
  ).rejects.toThrow('tx-stats.json: fetch failed (ENOTFOUND)');
  expect(save).toHaveBeenCalledOnce();
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('the daily leaderboard reading (#889, Postgres)', () => {
  const schema = `leaderboard_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const run = (at = now) => {
    vi.setSystemTime(at);
    return new LeaderboardWorker(
      new LeaderboardStore(db),
      {} as never,
    ).process();
  };
  const snapshots = (days: number) =>
    db.query<{ on: string; source: string; read_at: Date }[]>(
      `SELECT generated_on::text AS on,source,read_at FROM app_leaderboard_snapshots
       WHERE days=$1 ORDER BY 1`,
      [days],
    );
  const figures = (days: number, on = '2026-12-20') =>
    db.query<Snapshot['apps']>(
      `SELECT label,name,transactions,rank FROM app_leaderboard_figures
       WHERE days=$1 AND generated_on=$2 ORDER BY rank`,
      [days, on],
    );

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
      new AppLeaderboard1798570800000().up(queryRunner),
    );
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('starts with the 30-day history, as the job itself would have saved it', async () => {
    const history = await snapshots(30);
    expect(history).toHaveLength(62);
    expect(history[0]).toMatchObject({
      on: '2026-01-20',
      source: 'cardano.org',
    });
    expect(history.at(-1).on).toBe('2026-12-20');
    expect(await figures(30)).toEqual(parseStats(month, 30, now).apps);
    expect(await snapshots(365)).toEqual([]);
  });

  it('keeps the history under the label an app has now, so its trend has no false gap', async () => {
    // entity_work_items refuses a label with a space, so no record could match one.
    expect(
      await db.query(
        "SELECT DISTINCT label FROM app_leaderboard_figures WHERE label ~ '[[:space:]A-Z]'",
      ),
    ).toEqual([]);
    const points = await db.query<{ label: string; points: number }[]>(
      `SELECT label,count(*)::int AS points FROM app_leaderboard_figures
       WHERE label IN ('liqwid-finance','indigo-protocol','genius-yield','geniusyield') GROUP BY 1 ORDER BY 1`,
    );
    expect(points).toEqual([
      { label: 'genius-yield', points: 62 },
      { label: 'indigo-protocol', points: 62 },
      { label: 'liqwid-finance', points: 62 },
    ]);
  });

  it('saves both periods, and the same file read twice once', async () => {
    await expect(run()).resolves.toEqual({
      'tx-stats.json': '2026-12-20',
      'tx-stats-73epochs.json': '2026-12-20',
    });
    await run(later(24));
    expect(await snapshots(30)).toHaveLength(62);
    expect(await snapshots(365)).toEqual([
      { on: '2026-12-20', source: 'cardano.org', read_at: later(24) },
    ]);
    expect(await figures(365)).toEqual(parseStats(year, 365, now).apps);
    // No token goes along: the files are public.
    const [address, options] = fetchMock.mock.calls.at(-1);
    expect(address).toContain('/cardano-foundation/cardano-org/staging/');
    expect(JSON.stringify(options)).not.toMatch(/authorization/i);
  });

  it('adds a snapshot when the files have a new date, and keeps the one before', async () => {
    await run();
    const before = await figures(30);
    files['tx-stats.json'] = () =>
      Response.json(
        file({ metadata: { ...month.metadata, generated: '2026-12-25' } }),
      );
    await run(later(24));
    expect(await snapshots(30)).toHaveLength(63);
    expect(await figures(30, '2026-12-25')).toHaveLength(2);
    expect(await figures(30)).toEqual(before);
  });

  it('replaces figures that were corrected under the same date, but never with an older reading', async () => {
    const store = new LeaderboardStore(db);
    const corrected = parseStats(file(), 30, now);
    await store.save(corrected, later(2));
    await store.save(parseStats(month, 30, now), later(1));
    expect(await figures(30)).toEqual(corrected.apps);
  });

  it.each([
    ['is missing', () => new Response('Not found', { status: 404 })],
    ['is not JSON', () => new Response('<html>')],
    ['has changed', () => Response.json(file({ appStats: {} }))],
  ])(
    'fails when one file %s, keeps its last figures and still saves the other',
    async (_name, answer) => {
      const before = await figures(30);
      files['tx-stats.json'] = answer;
      await expect(run()).rejects.toThrow('tx-stats.json: ');
      expect(await figures(30)).toEqual(before);
      expect(await snapshots(30)).toHaveLength(62);
      expect(await figures(365)).not.toEqual([]);
    },
  );
});
