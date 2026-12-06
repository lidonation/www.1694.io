import { z } from 'zod';
import type { MboUrlState } from './mboRoutes';
import { fundingGroupSchema, cycleState } from './fundingGroups';
import type { CycleSummary } from '@/services/cycleSummary.types';
import { parseCycleSummary } from '@/services/cycleSummary.schema';

// Shared with the group detail record (mboGroupDetail.ts).
export const mboSlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const mboTextSchema = z.string().trim().min(1);
export const mboHttpUrlSchema = z
  .url()
  .refine((v) => ['https:', 'http:'].includes(new URL(v).protocol));
/** A dated source: where a statement comes from and when it was read. */
export const mboEvidenceSchema = z.object({
  url: mboHttpUrlSchema,
  readAt: z.iso.date(),
  note: mboTextSchema,
});
const slug = mboSlugSchema;
const text = mboTextSchema;
const evidence = mboEvidenceSchema;
const role = z.object({
  status: z.enum(['confirmed', 'none', 'unresolved']),
  reason: text.optional(),
  evidence: z.array(evidence).optional(),
});
const cycleFigures = z
  .object({
    scope: z.enum(['Current', 'Historical']),
    cycle: z.object({ slug, label: text, state: cycleState }),
    kind: z.string(),
    cards: z.unknown(),
    bySource: z.array(z.unknown()),
  })
  .transform((value, ctx) => {
    let summary: CycleSummary;
    try {
      // The process summary's own card validation; the directory omits series.
      summary = parseCycleSummary({
        ...value,
        group: 'directory',
        cycle: value.cycle.slug,
      });
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid directory cycle figures',
      });
      return z.NEVER;
    }
    return { scope: value.scope, cycle: value.cycle, summary };
  });
const fundingSummary = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('not-applicable'),
    model: z.literal('not-applicable'),
    label: text,
    reason: text,
  }),
  z.object({
    state: z.literal('available'),
    model: z.enum(['per-proposal', 'lump-sum']),
    current: cycleFigures,
  }),
  z.object({
    state: z.literal('unavailable'),
    model: z.enum(['per-proposal', 'lump-sum']),
    label: text,
    reason: text,
    retryable: z.literal(true).optional(),
    historical: cycleFigures.nullable(),
  }),
]);
export const mboGroupSchema = z.object({
  slug,
  name: text,
  kind: z.enum(['MBO', 'DAO', 'Group']),
  kindLabel: text,
  description: text,
  aliases: z.array(text),
  fundingRoles: z.object({ recipient: role, administrator: role }),
  cycles: z.array(z.object({ slug, label: text })),
  defaultCycle: slug.nullable(),
  logo: fundingGroupSchema.shape.logo.nullable().optional(),
  identitySource: evidence.optional(),
  relationships: z
    .array(
      z.object({
        type: z.enum(['project-of', 'related-project']),
        groupSlug: slug,
        source: evidence,
      }),
    )
    .optional(),
  fundingSummary: fundingSummary.optional(),
});
const entries = z.array(mboGroupSchema);
export const mboGroupsSchema = z
  .union([
    entries,
    z
      .object({
        total: z.number().int().nonnegative(),
        count: z.number().int().nonnegative(),
        entries,
      })
      .refine(
        (v) => v.count === v.entries.length && v.total >= v.count,
        'Inconsistent directory counts',
      )
      .transform((v) => v.entries),
  ])
  .refine(
    (groups) =>
      new Set(groups.map((group) => group.slug)).size === groups.length,
    'Duplicate group slug',
  );
export type MboGroup = z.infer<typeof mboGroupSchema>;
export type MboFundingRole =
  'both' | 'recipient' | 'administrator' | 'none' | 'unverified';

/** One reading of the two independently evidenced roles, for filters and cards. */
export function mboFundingRole({
  fundingRoles: { recipient, administrator },
}: Pick<MboGroup, 'fundingRoles'>): MboFundingRole {
  const receives = recipient.status === 'confirmed';
  const administers = administrator.status === 'confirmed';
  if (receives && administers) return 'both';
  if (receives) return 'recipient';
  if (administers) return 'administrator';
  return recipient.status === 'none' && administrator.status === 'none'
    ? 'none'
    : 'unverified';
}

export function filterMboGroups(
  groups: readonly MboGroup[],
  state: MboUrlState,
) {
  const query = state.q.toLowerCase();
  return groups
    .filter((group) => {
      const role = mboFundingRole(group);
      if (state.kind && group.kind.toLowerCase() !== state.kind) return false;
      if (
        query &&
        ![group.name, ...group.aliases].some((name) =>
          name.toLowerCase().includes(query),
        )
      )
        return false;
      // A combined role satisfies either single-role filter.
      return !state.role || role === state.role || role === 'both';
    })
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
}
