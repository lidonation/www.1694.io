import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';

const project = 'voltaire/www.1694.io';
const origin = 'https://gitlab.2lovelaces.io';
const day = 86_400_000;
const summaryDays = 90;

const projectPages = `${origin}/${project}/-/`;
const url = z.url().startsWith(projectPages);
const time = z.iso.datetime({ offset: true });
const issueRow = z.object({
  iid: z.int().positive(),
  title: z.string().min(1),
  web_url: url,
  state: z.enum(['opened', 'closed']),
  // Anything but an explicit false is dropped, a missing field included.
  confidential: z.unknown().optional(),
  created_at: time,
  closed_at: time.nullable(),
  labels: z.array(z.string()),
  milestone: z
    .object({
      iid: z.int().positive(),
      title: z.string().min(1),
      state: z.string(),
      // A milestone shared by the group has an address outside the project.
      web_url: z.url(),
    })
    .nullable(),
});
const changeRow = z.object({
  iid: z.int().positive(),
  title: z.string(),
  web_url: url,
  merged_at: time,
});
const releaseRow = z.object({
  tag_name: z.string().min(1),
  released_at: time,
  upcoming_release: z.boolean(),
  _links: z.object({ self: url }),
});
const pipelineRow = z.object({
  id: z.int().positive(),
  status: z.string(),
  source: z.string(),
  created_at: time,
  web_url: url,
});
const branchRow = z.object({ commit: z.object({ id: z.string().min(1) }) });
const commitRow = z.object({
  id: z.string().min(8),
  title: z.string(),
  author_name: z.string(),
  authored_date: time,
  parent_ids: z.array(z.string()),
  web_url: url,
});
const timePage = z.object({
  // GraphQL answers 200 with a list of errors, and sometimes half the data.
  errors: z.undefined().optional(),
  data: z.object({
    project: z.object({
      timelogs: z.object({
        nodes: z.array(
          z.object({
            id: z.string().min(1),
            spentAt: time,
            // Seconds; a correction is negative.
            timeSpent: z.int(),
            issue: z
              .object({ confidential: z.unknown().optional() })
              .nullable(),
          }),
        ),
        pageInfo: z.object({
          hasNextPage: z.boolean(),
          endCursor: z.string().nullable(),
        }),
      }),
    }),
  }),
});

export type Commit = {
  kind: 'new' | 'fixed' | 'docs' | 'other';
  title: string;
  hash: string;
  url: string;
  at: string;
};
/** Commits by the UTC day they were written, up to and including `head`. */
export type SavedCommits = { head: string; days: Record<string, Commit[]> };
export type Change = {
  kind: 'new' | 'fixed';
  title: string;
  url: string;
  on: string;
};
export type Work = {
  title: string;
  url: string;
  status: 'progress' | 'review' | 'planned';
};
export type ProjectActivity = {
  page: {
    changes: Change[];
    work: Work[];
    issues: { openedOn: string; closedOn: string | null }[];
    milestones: { title: string; url: string; open: number; closed: number }[];
    releases: { name: string; url: string; on: string }[];
    checks: { passed: boolean; url: string; on: string }[];
    commitDays: { on: string; count: number }[];
    timeDays: { on: string; seconds: number }[];
  };
  summary: {
    new: number;
    fixed: number;
    active: number;
    weeks: number[];
    latest: Change[];
  };
  work: Work[];
  commits: SavedCommits;
};

const dateOf = (value: string | Date) =>
  new Date(value).toISOString().slice(0, 10);
const newestFirst = (a: string, b: string) => Date.parse(b) - Date.parse(a);
const sensitive = (title: string) =>
  /secur|vulnerab|exploit|\b(?:cve|rce|xss|csrf|ssrf)\b/i.test(title);

/**
 * One public answer. No token is ever sent, so GitLab itself answers with what
 * a signed-out visitor can see.
 */
async function readPublic(address: URL, what: string): Promise<Response> {
  const response = await outboundFetch(address.href, {
    upstream: 'gitlab-public',
    cache: { bypass: true },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok)
    throw new Error(`GitLab answered ${response.status} for ${what}`);
  return response;
}

function read(path: string, page?: string): Promise<Response> {
  const address = new URL(
    `${origin}/api/v4/projects/${encodeURIComponent(project)}/${path}`,
  );
  if (page) {
    address.searchParams.set('per_page', '100');
    address.searchParams.set('page', page);
  }
  return readPublic(address, path);
}

/** Every page of a public list. */
async function readAll<T>(
  path: string,
  row: z.ZodType<T>,
  key: (value: T) => string | number,
  { maxPages = 200, mayBeEmpty = false } = {},
): Promise<T[]> {
  const found = new Map<string | number, T>();
  let page = '1';
  for (let reads = 0; page; reads++) {
    if (reads >= maxPages) throw new Error(`Too many pages of ${path}`);
    const response = await read(path, page);
    // Lists can shift between pages, so a record may be seen twice.
    for (const value of z.array(row).parse(await response.json()))
      found.set(key(value), value);
    page = response.headers.get('x-next-page') ?? '';
  }
  if (!found.size && !mayBeEmpty)
    throw new Error(`GitLab returned no rows for ${path}`);
  return [...found.values()];
}

/**
 * Time logged on public issues and merge requests, by the UTC day it was spent.
 * Only GraphQL gives the day; the lists above hold one total for each issue.
 */
async function readTimeDays(): Promise<ProjectActivity['page']['timeDays']> {
  const entries = new Map<string, { on: string; seconds: number }>();
  let after: string | null = null;
  for (let reads = 0; ; reads++) {
    if (reads >= 200) throw new Error('Too many pages of logged time');
    const address = new URL(`${origin}/api/graphql`);
    address.searchParams.set(
      'query',
      `query ($after: String) {
        project(fullPath: "${project}") {
          timelogs(first: 100, after: $after) {
            nodes { id spentAt timeSpent issue { confidential } }
            pageInfo { hasNextPage endCursor }
          }
        }
      }`,
    );
    address.searchParams.set('variables', JSON.stringify({ after }));
    const response = await readPublic(address, 'logged time');
    const { nodes, pageInfo } = timePage.parse(await response.json()).data
      .project.timelogs;
    for (const { id, spentAt, timeSpent, issue } of nodes)
      if (!issue || issue.confidential === false)
        entries.set(id, { on: dateOf(spentAt), seconds: timeSpent });
    if (!pageInfo.hasNextPage) break;
    after = pageInfo.endCursor;
  }
  const days = new Map<string, number>();
  for (const { on, seconds } of entries.values())
    days.set(on, (days.get(on) ?? 0) + seconds);
  return [...days]
    .map(([on, seconds]) => ({ on, seconds }))
    .sort((a, b) => a.on.localeCompare(b.on));
}

/** The type and the text of a title such as `feat(ui)!: draw a calendar`. */
function parseTitle(title: string) {
  const match = /^([a-z]+)(?:\([^)]*\))?!?:\s*(.+)$/i.exec(title.trim());
  const text = match?.[2] ?? title.trim();
  return {
    type: match?.[1].toLowerCase() ?? '',
    text: text.charAt(0).toUpperCase() + text.slice(1),
  };
}

const commitKinds = new Map<string, Commit['kind']>([
  ['feat', 'new'],
  ['fix', 'fixed'],
  ['docs', 'docs'],
  ['test', 'docs'],
]);

/** A commit as the page lists it. Merges, releases and security work are not. */
function commitOf(row: z.infer<typeof commitRow>): Commit | null {
  if (
    row.parent_ids.length > 1 ||
    row.author_name === 'semantic-release-bot' ||
    /^(?:chore\(release\)|merge branch )/i.test(row.title) ||
    sensitive(row.title)
  )
    return null;
  const { type, text } = parseTitle(row.title);
  return {
    kind: commitKinds.get(type) ?? 'other',
    title: text,
    hash: row.id.slice(0, 8),
    url: row.web_url,
    at: new Date(row.authored_date).toISOString(),
  };
}

/**
 * Reads only what was added to `dev` since the saved copy. Everything is read
 * again when the history was rewritten: either `dev` no longer holds the saved
 * commit, or GitLab has forgotten it and answers the range with an empty list.
 */
async function readCommits(saved: SavedCommits | null): Promise<SavedCommits> {
  const branch = await read('repository/branches/dev');
  const head = branchRow.parse(await branch.json()).commit.id;
  if (saved?.head === head) return saved;
  const commits = (range: string, mayBeEmpty = false) =>
    readAll(
      `repository/commits?ref_name=${range}`,
      commitRow,
      (row) => row.id,
      { maxPages: 1000, mayBeEmpty },
    );
  const [added, removed] = saved
    ? await Promise.all([
        commits(`${saved.head}..${head}`, true),
        commits(`${head}..${saved.head}`, true),
      ])
    : [[], []];
  const continues = added.length > 0 && !removed.length;
  const days: SavedCommits['days'] = continues ? { ...saved?.days } : {};
  for (const row of continues ? added : await commits(head)) {
    const commit = commitOf(row);
    if (!commit) continue;
    const on = dateOf(commit.at);
    days[on] = [...(days[on] ?? []), commit];
  }
  for (const list of Object.values(days))
    list.sort((a, b) => newestFirst(a.at, b.at));
  return { head, days };
}

/** The visitor-facing change a merge request title describes, if any. */
function changeOf(row: z.infer<typeof changeRow>): Change | null {
  const { type, text } = parseTitle(row.title);
  if ((type !== 'feat' && type !== 'fix') || sensitive(row.title)) return null;
  return {
    kind: type === 'feat' ? 'new' : 'fixed',
    title: text.replace(/\s*\(#\d+\)\s*$/, ''),
    url: row.web_url,
    on: dateOf(row.merged_at),
  };
}

function statusOf(labels: string[]): Work['status'] {
  if (labels.includes('status::In Progress')) return 'progress';
  if (labels.includes('status::In Review')) return 'review';
  return 'planned';
}

function milestonesOf(issues: z.infer<typeof issueRow>[]) {
  const found = new Map<
    number,
    ProjectActivity['page']['milestones'][number]
  >();
  for (const { milestone, state } of issues) {
    if (
      milestone?.state !== 'active' ||
      !milestone.web_url.startsWith(projectPages) ||
      sensitive(milestone.title)
    )
      continue;
    const entry = found.get(milestone.iid) ?? {
      title: milestone.title,
      url: milestone.web_url,
      open: 0,
      closed: 0,
    };
    entry[state === 'opened' ? 'open' : 'closed']++;
    found.set(milestone.iid, entry);
  }
  return [...found.values()].sort((a, b) => b.open - a.open);
}

function summaryOf(
  changes: Change[],
  work: Work[],
  now: Date,
): ProjectActivity['summary'] {
  const today = Date.parse(dateOf(now));
  const weeks = Array<number>(Math.ceil(summaryDays / 7)).fill(0);
  const counts = { new: 0, fixed: 0 };
  for (const { kind, on } of changes) {
    const age = Math.max(0, (today - Date.parse(on)) / day);
    if (age >= summaryDays) continue;
    counts[kind]++;
    weeks[weeks.length - 1 - Math.floor(age / 7)]++;
  }
  return {
    ...counts,
    active: work.filter(({ status }) => status !== 'planned').length,
    weeks,
    latest: changes.slice(0, 3),
  };
}

export async function readProject(
  now: Date,
  saved: SavedCommits | null = null,
): Promise<ProjectActivity> {
  const [issueRows, changeRows, releaseRows, pipelineRows, commits, timeDays] =
    await Promise.all([
      readAll(
        'issues?scope=all&order_by=created_at&sort=asc',
        issueRow,
        (row) => row.iid,
      ),
      readAll(
        'merge_requests?scope=all&state=merged&target_branch=dev&order_by=created_at&sort=asc',
        changeRow,
        (row) => row.iid,
      ),
      readAll('releases', releaseRow, (row) => row.tag_name),
      readAll('pipelines?ref=main&source=push', pipelineRow, (row) => row.id),
      readCommits(saved),
      readTimeDays(),
    ]);
  const issues = issueRows.filter(
    (row) => row.confidential === false && !sensitive(row.title),
  );
  const order = { progress: 0, review: 1, planned: 2 };
  const work = issues
    .filter((row) => row.state === 'opened')
    .map((row) => ({
      title: row.title,
      url: row.web_url,
      status: statusOf(row.labels),
    }))
    .sort((a, b) => order[a.status] - order[b.status]);
  const changes = changeRows
    .sort((a, b) => newestFirst(a.merged_at, b.merged_at))
    .map(changeOf)
    .filter((change) => change !== null);
  return {
    page: {
      changes,
      work,
      issues: issues.map((row) => ({
        openedOn: dateOf(row.created_at),
        closedOn:
          row.state === 'closed' && row.closed_at
            ? dateOf(row.closed_at)
            : null,
      })),
      milestones: milestonesOf(issues),
      releases: releaseRows
        .filter((row) => !row.upcoming_release)
        .sort((a, b) => newestFirst(a.released_at, b.released_at))
        .map((row) => ({
          name: row.tag_name,
          url: row._links.self,
          on: dateOf(row.released_at),
        })),
      checks: pipelineRows
        .filter(
          ({ source, status }) =>
            source === 'push' && (status === 'success' || status === 'failed'),
        )
        .sort((a, b) => b.id - a.id)
        .map((row) => ({
          passed: row.status === 'success',
          url: row.web_url,
          on: dateOf(row.created_at),
        })),
      commitDays: Object.entries(commits.days)
        .map(([on, list]) => ({ on, count: list.length }))
        .sort((a, b) => a.on.localeCompare(b.on)),
      timeDays,
    },
    summary: summaryOf(changes, work, now),
    work,
    commits,
  };
}
