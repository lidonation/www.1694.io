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
  };
  summary: {
    new: number;
    fixed: number;
    active: number;
    weeks: number[];
    latest: Change[];
  };
  work: Work[];
};

const dateOf = (value: string | Date) =>
  new Date(value).toISOString().slice(0, 10);
const newestFirst = (a: string, b: string) => Date.parse(b) - Date.parse(a);
const sensitive = (title: string) =>
  /secur|vulnerab|exploit|\b(?:cve|xss|csrf|ssrf)\b/i.test(title);

/**
 * Every page of a public list. No token is ever sent, so GitLab itself answers
 * with what a signed-out visitor can see.
 */
async function readAll<T>(
  path: string,
  row: z.ZodType<T>,
  key: (value: T) => string | number,
): Promise<T[]> {
  const found = new Map<string | number, T>();
  let page = '1';
  for (let reads = 0; page; reads++) {
    if (reads >= 200) throw new Error(`Too many pages of ${path}`);
    const address = new URL(
      `${origin}/api/v4/projects/${encodeURIComponent(project)}/${path}`,
    );
    address.searchParams.set('per_page', '100');
    address.searchParams.set('page', page);
    const response = await outboundFetch(address.href, {
      upstream: 'gitlab-public',
      cache: { bypass: true },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok)
      throw new Error(`GitLab answered ${response.status} for ${path}`);
    // Lists can shift between pages, so a record may be seen twice.
    for (const value of z.array(row).parse(await response.json()))
      found.set(key(value), value);
    page = response.headers.get('x-next-page') ?? '';
  }
  if (!found.size) throw new Error(`GitLab returned no rows for ${path}`);
  return [...found.values()];
}

/** The visitor-facing change a merge request title describes, if any. */
function changeOf(row: z.infer<typeof changeRow>): Change | null {
  const match = /^(feat|fix)(?:\([^)]*\))?!?:\s*(.+)$/i.exec(row.title.trim());
  if (!match || sensitive(row.title)) return null;
  const title = match[2].replace(/\s*\(#\d+\)\s*$/, '');
  return {
    kind: match[1].toLowerCase() === 'feat' ? 'new' : 'fixed',
    title: title.charAt(0).toUpperCase() + title.slice(1),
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

export async function readProject(now: Date): Promise<ProjectActivity> {
  const [issueRows, changeRows, releaseRows, pipelineRows] = await Promise.all([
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
    },
    summary: summaryOf(changes, work, now),
    work,
  };
}
