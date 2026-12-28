import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { urls } from '@/constants/urls';

const count = z.int().nonnegative();
const day = z.iso.date();
const url = z
  .url()
  .startsWith('https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/');
const change = z.object({
  kind: z.enum(['new', 'fixed']),
  title: z.string(),
  url,
  on: day,
});
const work = z.object({
  title: z.string(),
  url,
  status: z.enum(['progress', 'review', 'planned']),
});
const page = z.object({
  changes: z.array(change),
  work: z.array(work),
  issues: z.array(z.object({ openedOn: day, closedOn: day.nullable() })),
  milestones: z.array(
    z.object({ title: z.string(), url, open: count, closed: count }),
  ),
  releases: z.array(z.object({ name: z.string(), url, on: day })),
  checks: z.array(z.object({ passed: z.boolean(), url, on: day })),
  // Missing from a copy saved before commits were read.
  commitDays: z.array(z.object({ on: day, count })).optional(),
  // Missing from a copy saved before logged time was read.
  timeDays: z.array(z.object({ on: day, seconds: z.int() })).optional(),
});
const commit = z.object({
  kind: z.enum(['new', 'fixed', 'docs', 'other']),
  title: z.string(),
  hash: z.string(),
  url,
});
const summary = z.object({
  new: count,
  fixed: count,
  active: count,
  weeks: z.array(count),
  latest: z.array(change),
});
export type Change = z.infer<typeof change>;
export type Work = z.infer<typeof work>;
export type ActivityPage = z.infer<typeof page>;
export type CommitDay = NonNullable<ActivityPage['commitDays']>[number];

function useActivity<T>(path: string, schema: z.ZodType<T>, enabled = true) {
  return useQuery({
    queryKey: ['project-activity', path],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `${urls.baseServerUrl.replace(/\/$/, '')}/project-activity${path}`,
        {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
        },
      );
      if (!response.ok) throw new Error('Project data unavailable');
      return z
        .object({ refreshedAt: z.iso.datetime(), data: schema })
        .parse(await response.json());
    },
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
export const useActivityPage = () => useActivity('', page);
export const useActivitySummary = () => useActivity('/summary', summary);
export const useOpenWork = (enabled: boolean) =>
  useActivity('/work', z.array(work), enabled);
export const useCommits = (on: string, enabled: boolean) =>
  useActivity(`/commits/${on}`, z.array(commit), enabled);

export const periods = ['7', '14', '30', '90', 'all'] as const;
export type Period = (typeof periods)[number];

const dayMs = 86_400_000;
const dayOf = (on: string) => Date.parse(on) / dayMs;
const isoDay = (value: number) =>
  new Date(value * dayMs).toISOString().slice(0, 10);

/** Counted back from the refresh date, so an old copy still adds up. */
export function within(on: string, today: string, period: Period) {
  return period === 'all' || dayOf(today) - dayOf(on) < Number(period);
}

/** Every day of the period in order, those without a commit included. */
export function commitDaysFor(
  found: readonly CommitDay[],
  today: string,
  period: Period,
): CommitDay[] {
  const last = dayOf(today);
  const first =
    period === 'all'
      ? Math.min(last, ...found.map(({ on }) => dayOf(on)))
      : last - Number(period) + 1;
  const counts = new Map(found.map(({ on, count }) => [on, count]));
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const on = isoDay(first + index);
    return { on, count: counts.get(on) ?? 0 };
  });
}

/** Weeks as columns from Sunday, with a name where each month starts. */
export function calendarFor(days: readonly CommitDay[]) {
  const offset = days.length ? new Date(days[0].on).getUTCDay() : 0;
  const cells = days.map((day, index) => ({
    ...day,
    week: Math.floor((offset + index) / 7),
    weekday: (offset + index) % 7,
  }));
  const months = cells
    .filter(({ on }, index) => index === 0 || on.endsWith('-01'))
    .map(({ on, week }) => ({ from: on, week }));
  // A first month with less than three weeks showing leaves no room for its name.
  if (months.length > 1 && months[1].week - months[0].week < 3) months.shift();
  return { cells, months };
}

export type Bucket = { from: string; values: number[] };

/** Days for short periods, weeks up to 90 days and months for all time. */
export function buckets(
  series: readonly (readonly string[])[],
  today: string,
  period: Period,
): Bucket[] {
  const all = series.flat();
  if (period === 'all') {
    if (!all.length) return [];
    const first = all.reduce((a, b) => (a < b ? a : b));
    const months: string[] = [];
    const at = new Date(`${first.slice(0, 7)}-01T00:00:00Z`);
    for (
      ;
      isoDay(at.valueOf() / dayMs) <= today;
      at.setUTCMonth(at.getUTCMonth() + 1)
    )
      months.push(isoDay(at.valueOf() / dayMs).slice(0, 7));
    return months.map((month) => ({
      from: `${month}-01`,
      values: series.map(
        (days) => days.filter((on) => on.startsWith(month)).length,
      ),
    }));
  }
  const size = Number(period) > 14 ? 7 : 1;
  const total = Math.ceil(Number(period) / size);
  return Array.from({ length: total }, (_, index) => {
    const age = total - 1 - index;
    const inBucket = (on: string) =>
      within(on, today, period) &&
      Math.floor((dayOf(today) - dayOf(on)) / size) === age;
    return {
      from: isoDay(
        dayOf(today) - Math.min((age + 1) * size, Number(period)) + 1,
      ),
      values: series.map((days) => days.filter(inBucket).length),
    };
  });
}

/** The middle time from opening to closing, in whole days, at least one. */
export function medianDays(issues: ActivityPage['issues']) {
  const days = issues
    .flatMap(({ openedOn, closedOn }) =>
      closedOn ? [dayOf(closedOn) - dayOf(openedOn)] : [],
    )
    .sort((a, b) => a - b);
  if (!days.length) return null;
  return Math.max(1, days[Math.ceil(days.length / 2) - 1]);
}

export function figuresFor(data: ActivityPage, today: string, period: Period) {
  const recent = (on: string) => within(on, today, period);
  const changes = data.changes.filter(({ on }) => recent(on));
  const closed = data.issues.filter(
    ({ closedOn }) => closedOn && recent(closedOn),
  );
  const checks = data.checks.filter(({ on }) => recent(on));
  return {
    new: changes.filter(({ kind }) => kind === 'new'),
    fixed: changes.filter(({ kind }) => kind === 'fixed'),
    hours:
      data.timeDays &&
      Math.round(
        data.timeDays
          .filter(({ on }) => recent(on))
          .reduce((total, { seconds }) => total + seconds, 0) / 3600,
      ),
    closed: closed.length,
    medianDays: medianDays(closed),
    releases: data.releases.filter(({ on }) => recent(on)),
    checks,
    checksPassed: checks.filter(({ passed }) => passed).length,
  };
}
