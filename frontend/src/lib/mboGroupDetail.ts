import { z } from 'zod';
import { cycleState, fundingGroupSchema } from './fundingGroups';
import {
  mboEvidenceSchema,
  mboGroupSchema,
  mboHttpUrlSchema,
  mboSlugSchema,
  mboTextSchema,
} from './mboGroups';

// The browser half of GET /funding-groups/:slug (#527). Only the blocks the
// group page renders are kept.
const text = mboTextSchema;
const slug = mboSlugSchema;
const http = mboHttpUrlSchema;
const date = z.iso.date();
const dated = mboEvidenceSchema;

const sourced = z.object({ url: http, readAt: date });
const figure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number().finite().nonnegative(),
    unit: z.literal('ADA'),
    source: z.object({ name: text, url: http, readAt: date }),
    mark: z.enum(['verified', 'reported', 'derived', 'matched']),
    note: text,
  }),
  z.object({
    availability: z.enum(['not published', 'not imported', 'not awarded']),
    reason: text,
  }),
]);
const fact = z.discriminatedUnion('status', [
  z.object({ status: z.literal('known'), id: text, source: dated }),
  z.object({ status: z.literal('unresolved'), reason: text }),
]);
const attribution = z.object({
  origin: fact,
  approvalProcess: fact,
  administrator: z.union([
    fact,
    z.object({
      status: z.literal('not-applicable'),
      reason: text,
      source: dated,
    }),
  ]),
  recipient: fact,
});
const internalPath = z
  .string()
  .regex(/^\/[a-z0-9-]+(?:\/[A-Za-z0-9%._~-]+)*$/)
  .refine((path) => !path.split('/').some((part) => /^\.+$/.test(part)));

const identity = z.discriminatedUnion('variant', [
  z.object({
    variant: z.literal('entity-linked'),
    slug,
    name: text,
    kind: z.enum(['MBO', 'DAO', 'Group']),
    kindLabel: text,
    identitySource: dated,
    entity: z.object({
      slug,
      href: internalPath.refine((path) =>
        path.startsWith('/cardano-treasury-funded-entities/'),
      ),
    }),
  }),
  z.object({
    variant: z.literal('standalone'),
    slug,
    name: text,
    kind: z.enum(['MBO', 'DAO', 'Group']),
    kindLabel: text,
    identitySource: dated,
    logo: fundingGroupSchema.shape.logo.nullable(),
    description: text,
    // A historical record is not an organisation, so it has no site of its own.
    officialSite: z.object({ url: http, host: text }).nullable(),
  }),
]);
const processCycle = z
  .object({
    slug,
    label: text,
    position: z.int().nonnegative(),
    state: cycleState,
    stale: z.boolean(),
    pollThreshold: z
      .object({
        percent: z.number().min(0).max(100),
        comparison: z.enum(['gt', 'gte']),
        basis: text,
      })
      .nullable(),
    startDate: date,
    endDate: date,
    dateMeaning: text,
    steps: z
      .array(
        z.object({
          position: z.int().positive(),
          key: slug,
          label: text,
          where: z.enum(['on-chain', 'off-chain', 'dao-contract', 'mixed']),
          detail: z.string(),
        }),
      )
      .min(1),
    sources: z
      .array(z.object({ key: text, label: text, url: http, readAt: date }))
      .min(1),
    evidence: z.array(
      z.object({
        path: text,
        mark: z.enum(['verified', 'reported', 'derived', 'matched', 'unknown']),
        sources: z.array(text).min(1),
        note: text,
      }),
    ),
    hasRecords: z.boolean(),
  })
  .refine((cycle) => cycle.startDate <= cycle.endDate);
const mechanism = z.object({
  kind: z.enum([
    'drep-poll',
    'dao-member-vote',
    'committee',
    'operating-group',
    'none-published',
    'genesis-keys',
  ]),
  title: text,
  how: text,
  passed: text,
  recordedAt: z.array(z.object({ label: text, url: http })),
});
const processBase = {
  // Not applicable: a record of past payments, which nobody can apply to.
  fundingModel: z.enum(['per-proposal', 'lump-sum', 'not-applicable']),
  mechanism: mechanism.nullable(),
  cycles: z.array(processCycle),
  defaultCycle: slug.nullable(),
  budgetRecords: z.string(),
  participation: z.object({ label: text, url: http }).nullable(),
};
const processSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('published'),
    ...processBase,
    selectedCycle: slug,
  }),
  z.object({
    status: z.literal('dates-unconfirmed'),
    ...processBase,
    selectedCycle: z.null(),
  }),
  z.object({ status: z.literal('no-process'), reason: text }),
  z.object({
    status: z.literal('read-failed'),
    message: text,
    retryable: z.literal(true),
  }),
]);
/** The only budget-record address a process may hand off to. */
export function mboBudgetRecordsPath(group: string, cycle: string | null) {
  const params = new URLSearchParams({ group });
  if (cycle) params.set('cycle', cycle);
  return `/cardano-governance-proposals?${params}`;
}

export const mboOwnWorkRecordSchema = z.object({
  id: text,
  kind: z.enum(['proposal', 'award', 'programme']),
  title: text,
  awarded: figure,
  paid: figure,
  reportedFigures: z
    .object({ awarded: figure.optional(), paid: figure.optional() })
    .optional(),
  attribution: attribution.optional(),
  statusEvidence: z.object({ mark: text, note: text }),
  evidence: z.array(sourced),
  recordHref: internalPath.refine((path) =>
    path.startsWith('/cardano-governance-proposals/'),
  ),
});
export const mboGroupDetailSchema = z
  .object({
    identity,
    fundingRoles: mboGroupSchema.shape.fundingRoles,
    // Older detail responses omit group reports during a rolling release.
    reportedFigures: z
      .array(
        fundingGroupSchema.shape.reportedFigures.unwrap().element.extend({
          value: z.union([text, z.number().nonnegative()]),
          mark: z.literal('reported'),
          note: text,
        }),
      )
      .default([]),
    correction: z.object({
      corrected: z.boolean(),
      requestedCycle: z.string().nullable(),
      cycle: slug.nullable(),
    }),
    process: processSchema,
    relationships: z.array(
      z.object({
        type: z.enum(['project-of', 'related-project']),
        groupSlug: slug,
        url: http,
        source: dated,
      }),
    ),
    ownWork: z.object({
      status: z.enum([
        'records',
        'not-applicable',
        'no-verified-records',
        'read-failed',
      ]),
      records: z.array(mboOwnWorkRecordSchema),
      coverage: text,
      retryable: z.literal(true).optional(),
    }),
    provenance: z.object({
      sources: z.array(
        z.object({ key: text, label: text, url: http, readAt: date }),
      ),
      coverage: z.array(text),
    }),
  })
  .refine(
    ({ ownWork }) =>
      (ownWork.status === 'records') === ownWork.records.length > 0,
    'Own-work records must match their status',
  )
  .refine(({ identity, process: funding }) => {
    if (
      funding.status !== 'published' &&
      funding.status !== 'dates-unconfirmed'
    )
      return true;
    const known = (cycle: string | null) =>
      cycle === null || funding.cycles.some((item) => item.slug === cycle);
    // A selection, default or budget-record handoff for another group or an
    // unpublished cycle is a failed read, never a link to show.
    return (
      known(funding.selectedCycle) &&
      known(funding.defaultCycle) &&
      funding.budgetRecords ===
        mboBudgetRecordsPath(identity.slug, funding.selectedCycle)
    );
  }, 'Funding process must stay within its group and published cycles');
export type MboGroupDetail = z.infer<typeof mboGroupDetailSchema>;
export type MboOwnWorkRecord = z.infer<typeof mboOwnWorkRecordSchema>;
export type MboProposalFigure = z.infer<typeof figure>;
export type MboAttribution = NonNullable<MboOwnWorkRecord['attribution']>;
export type MboGroupProcess = MboGroupDetail['process'];
export type MboProcessCycle = z.infer<typeof processCycle>;
export type MboGroupDetailResult =
  | { status: 'ok'; detail: MboGroupDetail }
  | { status: 'not-found' }
  | { status: 'failed' };
