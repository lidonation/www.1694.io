import { z } from 'zod';

const count = z.int().nonnegative();
const day = z.iso.date();
const instant = z.iso.datetime({ offset: true });
const url = z.url({ protocol: /^https$/ });
const finished = z.array(
  z.object({
    repository: z.string(),
    number: count.nullable(),
    title: z.string(),
    url,
    on: instant,
  }),
);

/** `GET /governance-actions/:id/work`: docs/specs/980-work-done-tab.md. */
export const actionWork = z.object({
  id: z.string(),
  enactedAt: instant,
  since: day,
  shortened: z.boolean(),
  repositories: z.array(
    z.object({
      name: z.string(),
      url,
      link: z.enum(['suggested', 'confirmed']),
      shared: z.boolean(),
      missingSince: instant.nullable(),
      read: z.object({ at: instant, outOfDate: z.boolean() }).nullable(),
    }),
  ),
  progressPages: z.array(z.object({ name: z.string(), url })),
  work: z
    .object({
      firstWeek: day,
      weeklyCommits: z.array(count),
      totals: z.object({
        commits: count,
        pullRequestsMerged: count,
        issuesClosed: count,
        issuesOpen: count,
        releases: count,
      }),
      finished: z.object({
        issues: finished,
        pullRequests: finished,
        releases: finished,
      }),
      open: z.array(
        z.object({
          repository: z.string(),
          number: count,
          title: z.string(),
          url,
          updatedAt: instant,
        }),
      ),
    })
    .nullable(),
});
export type ActionWork = z.infer<typeof actionWork>;
export type FinishedKind = keyof NonNullable<ActionWork['work']>['finished'];
