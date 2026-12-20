import { z } from 'zod';

const text = z.string().trim().min(1);
const link = z.url({ protocol: /^https?$/ });
const source = z.object({ name: text, url: link, readAt: z.iso.date() });

/** Steps every grant round shares, in order. */
export const GRANT_ROUND_STEPS = [
  'call',
  'awarded',
  'delivering',
  'complete',
] as const;

export const GRANT_STATES = [
  'complete',
  'in-progress',
  'closed',
  'awarded',
  'unknown',
] as const;
export const MILESTONE_STATES = [
  'delivered',
  'in-review',
  'pending',
  'unknown',
] as const;

export const grantMilestoneSchema = z.object({
  id: text,
  label: text,
  state: z.enum(MILESTONE_STATES),
  evidence: z.array(link).max(10),
  date: z.iso.date().nullable().optional(),
});

/** A committee grant: paid off-chain by the committee, facts as the source publishes them. */
export const grantSchema = z
  .object({
    committee: text,
    programme: text,
    cohort: text.nullable().optional(),
    grantee: text,
    country: text.nullable().optional(),
    deliverable: text,
    scope: text.nullable().optional(),
    status: z.object({ text, state: z.enum(GRANT_STATES) }),
    milestones: z.array(grantMilestoneSchema),
    closeOutReport: link.nullable().optional(),
    call: z.object({ title: text, url: link }).nullable().optional(),
    page: link.nullable().optional(),
    proposal: link.nullable().optional(),
    fundedFrom: text.nullable().optional(),
    source,
  })
  .superRefine((grant, ctx) => {
    const ids = grant.milestones.map((m) => m.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate milestone id' });
  });

export type Grant = z.infer<typeof grantSchema>;
export type GrantMilestone = z.infer<typeof grantMilestoneSchema>;

export function milestoneProgress(grant: Pick<Grant, 'milestones'>) {
  return {
    delivered: grant.milestones.filter((m) => m.state === 'delivered').length,
    total: grant.milestones.length,
  };
}
