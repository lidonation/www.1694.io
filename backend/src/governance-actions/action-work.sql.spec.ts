import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import { actionReads, chainAction } from '../../test/gateway-actions.fake';
import { canonicalActionId } from '../governance/action-id';
import type { GatewayActions } from '../governance/gateway-actions';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityWorkRecords1798452000000 } from '../migrations/1798452000000-EntityWorkRecords';
import { GithubRepositories1798509600000 } from '../migrations/1798509600000-GithubRepositories';
import { GithubRepositoryWork1798848000000 } from '../migrations/1798848000000-GithubRepositoryWork';
import { ActionWorkService } from './action-work.service';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

/** A Wednesday. */
const NOW = new Date('2026-12-30T12:00:00Z');
const TODAY = '2026-12-30T04:20:00.000Z';
const ref = (letter: string) => `${letter.repeat(64)}#0`;
/** Enacted on Wednesday 9 December 2026. */
const FUNDED = ref('a');
const OLD = ref('b');
const OPEN = ref('c');
const HARD_FORK = ref('d');
const STARTS = new Map([
  [700, '2026-12-09T21:44:51.000Z'],
  [500, '2024-03-01T21:44:51.000Z'],
]);

describe.skipIf(!url)('work in the code behind an action (PostgreSQL)', () => {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `action_work_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const enacted = (action: string, epoch: number, type: string) =>
    chainAction(action, {
      governance_type: type,
      ratified_epoch: epoch - 1,
      enacted_epoch: epoch,
    });
  const epochBounds = vi.fn<GatewayActions['epochBounds']>();
  const gateway = {
    ...actionReads(() =>
      Promise.resolve({
        actions: [
          enacted(FUNDED, 700, 'treasury_withdrawals'),
          enacted(OLD, 500, 'treasury_withdrawals'),
          enacted(HARD_FORK, 700, 'hard_fork_initiation'),
          chainAction(OPEN, { governance_type: 'treasury_withdrawals' }),
        ],
        updatedAt: TODAY,
        epoch: 704,
      }),
    ),
    anchor: () => Promise.resolve({ state: null, document: null }),
    withdrawals: () => Promise.resolve([]),
    epochBounds,
  } as unknown as GatewayActions;
  const read = (action = FUNDED) =>
    new ActionWorkService(
      db,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      { getChainEpoch: () => Promise.resolve(704) } as never,
      gateway,
    ).read(action);

  const item = (name: string, { by = 'ent_io', shared = false } = {}) =>
    db.query(
      `INSERT INTO entity_work_items VALUES($1,$2,$3,$4,'public_record','2026-12-29','Private evidence')`,
      [
        by,
        name.includes('/') ? 'github_repository' : 'github_organisation',
        name,
        shared,
      ],
    );
  const link = (
    name: string,
    {
      by = 'ent_io',
      source = 'cardano_treasury',
      id = FUNDED,
      network = 'mainnet',
      confirmed = false,
    } = {},
  ) =>
    db.query(
      `INSERT INTO entity_work_links VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $7 THEN 'confirmed' ELSE 'suggested' END,
        CASE WHEN $7 THEN 'Private reviewer' END,CASE WHEN $7 THEN '2026-12-30'::date END,'public_record','2026-12-29','Private evidence')`,
      [
        by,
        name.includes('/') ? 'github_repository' : 'github_organisation',
        name,
        network,
        source,
        id,
        confirmed,
      ],
    );
  /** What the job found under an item; GitHub gives the name in its own case. */
  const found = async (name: string, held = [name], by = 'ent_io') => {
    await db.query(
      `INSERT INTO github_repositories(id,name,url,checked_at) VALUES($1,$1,'https://github.com/'||$1,$2) ON CONFLICT DO NOTHING`,
      [name, TODAY],
    );
    for (const holder of held)
      await db.query(
        'INSERT INTO entity_work_repositories VALUES($1,$2,$3,$4)',
        [
          by,
          holder.includes('/') ? 'github_repository' : 'github_organisation',
          holder,
          name,
        ],
      );
  };
  /** One commit on each of `commits`. */
  const work = (
    name: string,
    commits: string[] = [],
    { firstDay = '2026-12-01', readAt = TODAY } = {},
  ) => {
    const day = (at: string) => Date.parse(at.slice(0, 10)) / 86_400_000;
    const daily = Array<number>(day(readAt) - day(firstDay) + 1).fill(0);
    for (const at of commits) daily[day(at) - day(firstDay)]++;
    return db.query('INSERT INTO github_repository_work VALUES($1,$2,$3,$4)', [
      name,
      readAt,
      firstDay,
      daily,
    ]);
  };
  const done = (
    name: string,
    kind: 'issue' | 'pull_request' | 'release',
    number: number,
    at: string,
    open = false,
  ) =>
    db.query(`INSERT INTO github_work_items VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [
      name,
      `https://github.com/${name}/${kind}/${number}`,
      kind,
      kind === 'release' ? null : number,
      `${kind} ${number}`,
      open
        ? 'open'
        : { issue: 'closed', pull_request: 'merged', release: 'published' }[
            kind
          ],
      at,
      open ? null : at,
    ]);

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async ({ queryRunner: r }) => {
      for (const migration of [
        FundingGroups1796175000000,
        EntityRegistry1796400000000,
        EntityMerges1796425500000,
        EntityWorkRecords1798452000000,
        GithubRepositories1798509600000,
        GithubRepositoryWork1798848000000,
      ])
        await new migration().up(r);
      await r.query(
        `INSERT INTO entities(id,slug,kind) VALUES('ent_io','io','company'),('ent_other','other','company');
         INSERT INTO entity_slugs(slug,entity_id) VALUES('io','ent_io'),('other','ent_other')`,
      );
    });
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    epochBounds.mockImplementation((epochs) =>
      Promise.resolve(
        new Map(
          epochs.flatMap((epoch) => {
            const start = STARTS.get(epoch);
            return start ? [[epoch, { start, end: start }] as const] : [];
          }),
        ),
      ),
    );
    return db.query(
      'TRUNCATE entity_work_items,github_repositories,funding_cycles CASCADE',
    );
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('counts from the day of enactment, by week, over every linked repository', async () => {
    for (const name of ['io/leios', 'io/node']) {
      await item(name);
      await found(name);
    }
    await link('io/leios');
    await link('io/node', { confirmed: true });
    await work('io/leios', [
      '2026-12-08', // The day before enactment.
      '2026-12-09',
      '2026-12-13',
      '2026-12-14',
      '2026-12-30',
    ]);
    await work('io/node', ['2026-12-14']);
    await done('io/leios', 'issue', 1, '2026-12-08T23:59:59Z');
    await done('io/leios', 'issue', 2, '2026-12-20T00:00:00Z');
    await done('io/node', 'issue', 3, '2026-12-21T00:00:00Z');
    await done('io/node', 'pull_request', 4, '2026-12-22T00:00:00Z');
    await done('io/leios', 'release', 5, '2026-12-23T00:00:00Z');
    await done('io/leios', 'issue', 6, '2020-01-01T00:00:00Z', true);

    const answer = await read();
    expect(answer).toMatchObject({
      id: canonicalActionId(FUNDED),
      enactedAt: '2026-12-09T21:44:51.000Z',
      since: '2026-12-09',
      shortened: false,
      progressPages: [],
      repositories: [
        {
          name: 'io/leios',
          url: 'https://github.com/io/leios',
          link: 'suggested',
          shared: false,
          missingSince: null,
          read: { at: TODAY, outOfDate: false },
        },
        { name: 'io/node', link: 'confirmed' },
      ],
      work: {
        firstWeek: '2026-12-07',
        weeklyCommits: [2, 2, 0, 1],
        totals: {
          commits: 5,
          pullRequestsMerged: 1,
          issuesClosed: 2,
          issuesOpen: 1,
          releases: 1,
        },
        finished: {
          issues: [
            {
              repository: 'io/node',
              number: 3,
              title: 'issue 3',
              url: 'https://github.com/io/node/issue/3',
              on: '2026-12-21T00:00:00.000Z',
            },
            { number: 2 },
          ],
          pullRequests: [{ number: 4 }],
          releases: [{ number: null, title: 'release 5' }],
        },
        open: [{ number: 6, updatedAt: '2020-01-01T00:00:00.000Z' }],
      },
    });
    expect(JSON.stringify(answer)).not.toContain('Private');
  });

  it('follows a link to a proposal that names the action, by its current or an earlier ID', async () => {
    await db.query(
      `INSERT INTO funding_groups(slug,position,record) VALUES('intersect',1,'{}') ON CONFLICT DO NOTHING`,
    );
    await db.query(
      `INSERT INTO funding_cycles VALUES('intersect','2026',1,'2026-01-01','2026-12-31',$1)`,
      [
        JSON.stringify({
          proposalList: {
            rows: [
              {
                id: 'new',
                detail: { legacyIds: ['old'] },
                action: { id: FUNDED },
              },
              { id: 'elsewhere', action: { id: OLD } },
              { id: 'none', action: null },
            ],
          },
        }),
      ],
    );
    for (const [name, id] of [
      ['io/by-id', 'new'],
      ['io/by-old-id', 'old'],
      ['io/other-action', 'elsewhere'],
      ['io/no-action', 'none'],
    ]) {
      await item(name);
      await link(name, { source: 'intersect', id });
    }
    expect((await read()).repositories.map(({ name }) => name)).toEqual([
      'io/by-id',
      'io/by-old-id',
    ]);
  });

  it('lists nothing for a whole organisation, another network or another action', async () => {
    await item('io');
    await found('io/leios', ['io']);
    await link('io');
    await item('io/elsewhere');
    await link('io/elsewhere', { network: 'preview' });
    await link('io/elsewhere', { id: OLD });
    expect(await read()).toMatchObject({ repositories: [], work: null });
  });

  it('counts a repository once when two entities link it, and says that it is shared', async () => {
    for (const by of ['ent_io', 'ent_other']) {
      await item('io/leios', { by, shared: true });
      await found('io/leios', ['io/leios'], by);
      await link('io/leios', { by, confirmed: by === 'ent_other' });
    }
    await work('io/leios', ['2026-12-10']);
    expect(await read()).toMatchObject({
      repositories: [{ name: 'io/leios', shared: true, link: 'confirmed' }],
      work: { totals: { commits: 1 } },
    });
  });

  it('sees that another entity holds a repository through its organisation', async () => {
    await item('io/leios');
    await found('io/leios');
    await link('io/leios');
    await item('io', { by: 'ent_other' });
    await found('io/leios', ['io'], 'ent_other');
    expect((await read()).repositories).toMatchObject([{ shared: true }]);
  });

  it('never calls a repository without a reading empty', async () => {
    await item('io/leios');
    await link('io/leios');
    expect(await read()).toMatchObject({
      repositories: [
        { name: 'io/leios', url: 'https://github.com/io/leios', read: null },
      ],
      work: null,
    });

    await found('io/leios');
    // Read for a later action only, so the first days are missing.
    await work('io/leios', ['2026-12-20'], { firstDay: '2026-12-10' });
    expect(await read()).toMatchObject({
      repositories: [{ read: null }],
      work: null,
    });
  });

  it('says when a reading is out of date, and when GitHub no longer shows the repository', async () => {
    for (const name of ['io/gone', 'io/late']) {
      await item(name);
      await found(name);
      await link(name);
      await work(name, ['2026-12-10'], { readAt: '2026-12-20T04:20:00.000Z' });
    }
    await db.query(
      `UPDATE github_repositories SET missing_since='2026-12-21T04:20:00Z' WHERE id='io/gone'`,
    );
    expect(await read()).toMatchObject({
      repositories: [
        {
          name: 'io/gone',
          missingSince: '2026-12-21T04:20:00.000Z',
          read: { outOfDate: false },
        },
        { name: 'io/late', missingSince: null, read: { outOfDate: true } },
      ],
      // The weeks end with the reading, so the days after it do not look quiet.
      work: { weeklyCommits: [2, 0], totals: { commits: 2 } },
    });
  });

  it('goes back two years at most', async () => {
    await item('io/leios');
    await found('io/leios');
    await link('io/leios', { id: OLD });
    await work('io/leios', ['2024-12-29', '2024-12-30'], {
      firstDay: '2024-12-29',
    });
    expect(await read(OLD)).toMatchObject({
      since: '2024-12-30',
      shortened: true,
      work: { totals: { commits: 1 } },
    });
  });

  it('sends the open issues that changed last, and how many there are', async () => {
    await item('io/leios');
    await found('io/leios');
    await link('io/leios');
    await work('io/leios');
    for (let day = 10; day < 20; day++)
      await done('io/leios', 'issue', day, `2026-12-${day}T00:00:00Z`, true);
    const { work: answer } = await read();
    expect(answer.totals.issuesOpen).toBe(10);
    expect(answer.open.map(({ number }) => number)).toEqual([
      19, 18, 17, 16, 15, 14,
    ]);
  });

  it("links to the team's own progress page, once", async () => {
    for (const name of ['io/leios', 'io/node']) {
      await item(name);
      await link(name);
    }
    await db.query(
      `UPDATE entity_work_links SET progress_name='Tracker',progress_url='https://io.test/progress'`,
    );
    expect((await read()).progressPages).toEqual([
      { name: 'Tracker', url: 'https://io.test/progress' },
    ]);
  });

  it.each([
    ['an unknown action', ref('e')],
    ['something that is not an ID', 'nonsense'],
    ['an action that is still open', OPEN],
    ['an action that pays nothing', HARD_FORK],
  ])('answers 404 for %s', async (_name, action) => {
    await expect(read(action)).rejects.toThrow(NotFoundException);
  });

  it('answers 503 when the date of enactment cannot be read', async () => {
    epochBounds.mockResolvedValue(new Map());
    await expect(read()).rejects.toThrow(ServiceUnavailableException);
  });
});
