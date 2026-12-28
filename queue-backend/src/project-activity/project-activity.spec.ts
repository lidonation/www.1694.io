import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ProjectActivity1797200000000 } from '../../../backend/src/migrations/1797200000000-ProjectActivity';
import { ProjectActivityCommits1798420000000 } from '../../../backend/src/migrations/1798420000000-ProjectActivityCommits';
import { readProject, type SavedCommits } from './project-activity.source';
import { ProjectActivityWorker } from './project-activity.worker';

const web = 'https://gitlab.2lovelaces.io/voltaire/www.1694.io/-';
const now = new Date('2026-12-23T12:00:00Z');
const issue = (iid: number, title: string, extra: object = {}) => ({
  iid,
  title,
  web_url: `${web}/issues/${iid}`,
  state: 'opened',
  confidential: false,
  created_at: '2026-12-01T10:00:00Z',
  closed_at: null as string | null,
  labels: [] as string[],
  milestone: null as object | null,
  ...extra,
});
const change = (iid: number, title: string, merged_at: string) => ({
  iid,
  title,
  web_url: `${web}/merge_requests/${iid}`,
  merged_at,
});
const commit = (id: string, title: string, extra: object = {}) => ({
  id: id.padEnd(40, '0'),
  title,
  author_name: 'Ada',
  author_email: 'ada@example.com',
  authored_date: '2026-12-22T09:00:00.000+00:00',
  parent_ids: ['p'],
  web_url: `${web}/commit/${id.padEnd(40, '0')}`,
  ...extra,
});
const milestone = {
  iid: 9,
  title: 'Rich previews',
  state: 'active',
  web_url: `${web}/milestones/9`,
};
const entry = (
  id: number,
  spentAt: string,
  timeSpent: number,
  issue: object | null = { confidential: false },
) => ({ id: `gid://gitlab/Timelog/${id}`, spentAt, timeSpent, issue });
let lists: Record<string, object[]>;
let timeErrors: object[] | undefined;
let status: number;
let head: string;
const fetchMock = vi.fn((address: string, _options: RequestInit) => {
  const { pathname, searchParams } = new URL(address);
  if (pathname === '/api/graphql') {
    const { after } = JSON.parse(searchParams.get('variables'));
    const from = Number(after ?? 0);
    return Response.json(
      {
        errors: timeErrors,
        data: {
          project: {
            timelogs: {
              nodes: lists.time.slice(from, from + 2),
              pageInfo: {
                hasNextPage: from + 2 < lists.time.length,
                endCursor: String(from + 2),
              },
            },
          },
        },
      },
      { status },
    );
  }
  if (pathname.endsWith('/branches/dev'))
    return Response.json({ commit: { id: head } }, { status });
  const range = searchParams.get('ref_name');
  const rows = range?.includes('..')
    ? (lists[range] ?? [])
    : lists[pathname.split('/').at(-1)];
  const page = Number(searchParams.get('page'));
  const last = Math.ceil(rows.length / 2) || 1;
  return Response.json(rows.slice((page - 1) * 2, page * 2), {
    status,
    headers: { 'x-next-page': page < last ? String(page + 1) : '' },
  });
});

beforeEach(() => {
  status = 200;
  head = 'head1';
  timeErrors = undefined;
  lists = {
    time: [
      entry(1, '2026-12-22T00:00:00Z', 3600),
      entry(2, '2026-12-23T01:30:00+03:00', 5400),
      // Seen twice when the list shifts between pages.
      entry(2, '2026-12-23T01:30:00+03:00', 5400),
      entry(3, '2026-12-20T09:00:00Z', 7200, null),
      entry(4, '2026-12-20T09:00:00Z', -1800),
      entry(5, '2026-12-20T09:00:00Z', 9000, { confidential: true }),
      entry(6, '2026-12-20T09:00:00Z', 9000, {}),
    ],
    commits: [
      commit('aaaaaaaa1', 'feat(ui)!: draw a calendar (#7)'),
      commit('bbbbbbbb2', 'fix: hold the filter', {
        authored_date: '2026-12-23T01:30:00.000+03:00',
      }),
      commit('cccccccc3', 'test: cover the calendar', {
        authored_date: '2026-12-20T09:00:00.000+00:00',
      }),
      commit('dddddddd4', 'Tidy up'),
      commit('eeeeeeee5', "Merge branch 'x' into 'dev'", {
        parent_ids: ['p', 'q'],
      }),
      commit('ffffffff6', 'chore(release): 2.0.0'),
      commit('99999999a', 'Version 2', { author_name: 'semantic-release-bot' }),
      commit('88888888b', 'fix: close an exploit'),
      commit('88888888c', 'fix(frontend): patch Next.js RSC RCE'),
      commit('88888888d', "Merge branch 'dev' of https://example.com/x"),
    ],
    issues: [
      issue(1, 'Build a page', { labels: ['status::In Progress'], milestone }),
      issue(2, 'Private budget line', { confidential: true, milestone }),
      issue(3, 'No visibility given', { confidential: undefined }),
      issue(4, 'Fix a security hole in login'),
      issue(5, 'Closed work', {
        state: 'closed',
        closed_at: '2026-12-05T09:00:00Z',
        milestone,
      }),
      issue(6, 'Reviewed work', { labels: ['status::In Review'] }),
      issue(7, 'Later work'),
    ],
    merge_requests: [
      change(
        1,
        'feat(feeds)!: name DReps in moves (#12)',
        '2026-12-23T09:00:00Z',
      ),
      change(2, 'fix: keep the filter', '2026-12-22T09:00:00Z'),
      change(3, 'chore(release): merge v2 back', '2026-12-22T09:00:00Z'),
      change(4, 'fix(auth): close a Vulnerability', '2026-12-22T09:00:00Z'),
      change(5, 'feat: older page', '2026-09-20T09:00:00Z'),
      change(6, 'feature flags tidy', '2026-12-20T09:00:00Z'),
      change(7, 'feat: newest page', '2026-12-23T11:00:00Z'),
    ],
    releases: [
      {
        tag_name: 'v2.49.0',
        released_at: '2026-12-23T08:00:00Z',
        upcoming_release: false,
        _links: { self: `${web}/releases/v2.49.0` },
      },
    ],
    pipelines: [
      ['success', 'push', 3],
      ['failed', 'push', 2],
      ['running', 'push', 4],
      ['success', 'merge_request_event', 1],
    ].map(([state, source, id]) => ({
      id,
      status: state,
      source,
      created_at: '2026-12-23T08:00:00Z',
      web_url: `${web}/pipelines/${id}`,
    })),
  };
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('public project data', () => {
  test('keeps only public, visitor-facing records and sends no credentials', async () => {
    const { page, summary, work } = await readProject(now);
    expect(page.changes).toEqual([
      {
        kind: 'new',
        title: 'Newest page',
        url: `${web}/merge_requests/7`,
        on: '2026-12-23',
      },
      {
        kind: 'new',
        title: 'Name DReps in moves',
        url: `${web}/merge_requests/1`,
        on: '2026-12-23',
      },
      expect.objectContaining({ kind: 'fixed', title: 'Keep the filter' }),
      expect.objectContaining({ title: 'Older page' }),
    ]);
    expect(work.map(({ title, status }) => [title, status])).toEqual([
      ['Build a page', 'progress'],
      ['Reviewed work', 'review'],
      ['Later work', 'planned'],
    ]);
    expect(page.work).toEqual(work);
    expect(page.issues).toHaveLength(4);
    expect(page.milestones).toEqual([
      {
        title: 'Rich previews',
        url: `${web}/milestones/9`,
        open: 1,
        closed: 1,
      },
    ]);
    expect(page.releases).toEqual([
      { name: 'v2.49.0', url: `${web}/releases/v2.49.0`, on: '2026-12-23' },
    ]);
    expect(page.checks.map(({ passed }) => passed)).toEqual([true, false]);
    expect(summary).toMatchObject({ new: 2, fixed: 1, active: 2 });
    expect(summary.latest).toHaveLength(3);
    expect(summary.weeks).toHaveLength(13);
    expect(summary.weeks.at(-1)).toBe(3);

    const stored = JSON.stringify({ page, summary, work });
    for (const hidden of ['Private', 'visibility', 'security', 'Vulnerability'])
      expect(stored).not.toContain(hidden);
    for (const [address, options] of fetchMock.mock.calls) {
      expect(address).toMatch(
        /^https:\/\/gitlab\.2lovelaces\.io\/api\/(?:v4\/projects\/voltaire%2Fwww\.1694\.io\/|graphql\?)/,
      );
      const headers = new Headers(options.headers);
      for (const name of ['private-token', 'authorization', 'cookie'])
        expect(headers.has(name)).toBe(false);
      expect(address).not.toMatch(/token/i);
      expect(options.redirect).toBe('error');
    }
  });

  test('adds up the time logged on public work by UTC day', async () => {
    const { page } = await readProject(now);
    expect(page.timeDays).toEqual([
      { on: '2026-12-20', seconds: 5400 },
      { on: '2026-12-22', seconds: 9000 },
    ]);
  });

  test('lists commits by UTC day, without merges, releases, security work or authors', async () => {
    const { page, commits } = await readProject(now);
    expect(page.commitDays).toEqual([
      { on: '2026-12-20', count: 1 },
      { on: '2026-12-22', count: 3 },
    ]);
    expect(commits.head).toBe('head1');
    expect(commits.days['2026-12-22']).toEqual([
      expect.objectContaining({ kind: 'fixed', title: 'Hold the filter' }),
      {
        kind: 'new',
        title: 'Draw a calendar (#7)',
        hash: 'aaaaaaaa',
        url: `${web}/commit/${'aaaaaaaa1'.padEnd(40, '0')}`,
        at: '2026-12-22T09:00:00.000Z',
      },
      expect.objectContaining({ kind: 'other', title: 'Tidy up' }),
    ]);
    expect(commits.days['2026-12-20'][0].kind).toBe('docs');
    expect(JSON.stringify(commits)).not.toMatch(/Ada|ada@|exploit/i);
  });

  test('reads only new commits, and everything again after a rewritten history', async () => {
    const { commits: saved } = await readProject(now);
    const reads = () =>
      fetchMock.mock.calls
        .map(([address]) => new URL(address).searchParams.get('ref_name'))
        .filter(Boolean);

    fetchMock.mockClear();
    expect((await readProject(now, saved)).commits).toEqual(saved);
    expect(reads()).toEqual([]);

    head = 'head2';
    lists['head1..head2'] = [
      commit('77777777c', 'docs: explain it', {
        authored_date: '2026-12-22T23:00:00.000+00:00',
      }),
    ];
    const next = await readProject(now, saved);
    expect(reads().sort()).toEqual(['head1..head2', 'head2..head1']);
    expect(next.page.commitDays.at(-1)).toEqual({ on: '2026-12-22', count: 4 });
    expect(next.commits.days['2026-12-22'][0].title).toBe('Explain it');
    expect(saved.days['2026-12-22']).toHaveLength(3);

    head = 'head3';
    lists.commits = [commit('66666666d', 'feat: start over')];
    const rewritten = await readProject(now, next.commits);
    expect(reads()).toContain('head2..head3');
    expect(rewritten.page.commitDays).toEqual([{ on: '2026-12-22', count: 1 }]);

    // GitLab still knows the old commits, so the range has new ones as well.
    head = 'head4';
    lists.commits = [commit('55555555e', 'feat: start again')];
    lists['head3..head4'] = lists.commits;
    lists['head4..head3'] = [commit('66666666d', 'feat: start over')];
    const replaced = await readProject(now, rewritten.commits);
    expect(
      replaced.commits.days['2026-12-22'].map(({ title }) => title),
    ).toEqual(['Start again']);
  });

  test('a title that starts with the name of a built-in is other work', async () => {
    lists.commits = [commit('44444444f', 'constructor: take the options')];
    const { commits } = await readProject(now);
    expect(commits.days['2026-12-22'][0].kind).toBe('other');
  });

  test('a milestone shared by the group is left out and does not stop the refresh', async () => {
    lists.issues.push(
      issue(8, 'Shared work', {
        milestone: {
          ...milestone,
          web_url:
            'https://gitlab.2lovelaces.io/groups/voltaire/-/milestones/9',
        },
      }),
    );
    const { page, work } = await readProject(now);
    expect(work.map(({ title }) => title)).toContain('Shared work');
    expect(page.milestones).toEqual([
      {
        title: 'Rich previews',
        url: `${web}/milestones/9`,
        open: 1,
        closed: 1,
      },
    ]);
  });

  test.each([
    ['a refused read', () => (status = 401)],
    ['an empty list', () => (lists.issues = [])],
    ['half an answer', () => (timeErrors = [{ message: 'Timeout' }])],
    [
      'an address outside the project',
      () =>
        (lists.issues = [
          issue(1, 'Elsewhere', { web_url: 'https://example.com/1' }),
        ]),
    ],
  ])('%s fails the refresh', async (_name, arrange) => {
    arrange();
    await expect(readProject(now)).rejects.toThrow();
  });
});

describe('project activity worker', () => {
  test('a failed refresh fails its job and writes nothing', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    status = 503;
    const db = { query: vi.fn().mockResolvedValue([]) };
    await expect(
      new ProjectActivityWorker(db as never, {} as never).process(),
    ).rejects.toThrow();
    expect(db.query).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT'),
      expect.anything(),
    );
    expect(logged).toHaveBeenCalledOnce();
  });

  test('boot queues one shared run', async () => {
    const add = vi.fn();
    await new ProjectActivityWorker(
      {} as never,
      { add } as never,
    ).onModuleInit();
    expect(add).toHaveBeenCalledWith(
      'project-activity-job',
      {},
      expect.objectContaining({
        deduplication: { id: 'project-activity-boot' },
      }),
    );
  });
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
test.skipIf(!url)(
  'keeps the last good copy after a failure and never goes back in time',
  async () => {
    const schema = `activity_${randomUUID().replaceAll('-', '')}`;
    const db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    const saved = (): Promise<
      { work: object[]; commits: SavedCommits; refreshed_at: Date }[]
    > => db.query('SELECT * FROM project_activity');
    vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      const migration = new ProjectActivity1797200000000();
      await migration.up(runner);
      const commitsMigration = new ProjectActivityCommits1798420000000();
      await commitsMigration.up(runner);
      const worker = new ProjectActivityWorker(db, {} as never);
      await worker.process();
      const first = await saved();
      expect(first).toHaveLength(1);
      expect(first[0].work).toHaveLength(3);
      status = 500;
      await expect(worker.process()).rejects.toThrow();
      expect(await saved()).toEqual(first);
      status = 200;
      head = 'head2';
      lists['head1..head2'] = [commit('77777777c', 'docs: explain it')];
      await worker.process();
      expect((await saved())[0].commits.days['2026-12-22']).toHaveLength(4);
      expect((await saved())[0].refreshed_at.valueOf()).toBeGreaterThan(
        first[0].refreshed_at.valueOf(),
      );
      await db.query("UPDATE project_activity SET refreshed_at = '2999-01-01'");
      const newer = await saved();
      await worker.process();
      expect(await saved()).toEqual(newer);
      await commitsMigration.down(runner);
      await migration.down(runner);
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
