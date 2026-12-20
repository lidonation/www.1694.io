import { z } from 'zod';

const http = z.url({ protocol: /^https?$/ });
const text = z.string().min(1);

export const grantMilestoneSchema = z.object({
  id: text,
  label: text,
  state: z.enum(['delivered', 'in-review', 'pending', 'unknown']),
  evidence: z.array(http),
  date: z.iso.date().nullable().optional(),
});

export const grantSchema = z.object({
  committee: text,
  programme: text,
  cohort: text.nullable().optional(),
  grantee: text,
  country: text.nullable().optional(),
  deliverable: text,
  scope: text.nullable().optional(),
  status: z.object({
    text,
    state: z.enum(['complete', 'in-progress', 'closed', 'awarded', 'unknown']),
  }),
  milestones: z.array(grantMilestoneSchema),
  closeOutReport: http.nullable().optional(),
  call: z.object({ title: text, url: http }).nullable().optional(),
  page: http.nullable().optional(),
  proposal: http.nullable().optional(),
  fundedFrom: text.nullable().optional(),
  source: z.object({ name: text, url: http, readAt: z.string() }),
});

const trackFigure = z.union([
  z.object({ availability: z.literal('measured'), value: z.number() }),
  z.object({ availability: z.literal('not published') }),
]);
const progress = z.object({ delivered: z.number(), total: z.number() });

export const trackRecordSchema = z.object({
  basis: z.enum(['committee', 'grantee']),
  evidence: text,
  recordedOn: z.string(),
  grants: z.number().int().nonnegative(),
  awarded: trackFigure,
  unpublishedAmounts: z.number().int().nonnegative(),
  milestones: progress,
  rounds: z.array(z.object({ group: text, cycle: text, label: text })),
  items: z
    .array(
      z.object({
        id: text,
        title: text,
        grantee: text,
        group: text,
        cycle: text,
        awarded: trackFigure,
        state: text,
        milestones: progress,
      }),
    )
    .optional(),
});

export type Grant = z.infer<typeof grantSchema>;
export type GrantMilestone = z.infer<typeof grantMilestoneSchema>;
export type TrackRecord = z.infer<typeof trackRecordSchema>;

export function milestoneProgress(grant: Pick<Grant, 'milestones'>) {
  return {
    delivered: grant.milestones.filter((m) => m.state === 'delivered').length,
    total: grant.milestones.length,
  };
}
