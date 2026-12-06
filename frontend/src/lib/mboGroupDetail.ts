import { z } from 'zod';
import { fundingGroupSchema } from './fundingGroups';
import {
  mboEvidenceSchema,
  mboGroupSchema,
  mboHttpUrlSchema,
  mboSlugSchema,
  mboTextSchema,
} from './mboGroups';

// The browser half of GET /funding-groups/:slug (#527). Only the blocks the
// group page renders are kept; the funding process belongs to its own slice.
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
    availability: z.enum(['not published', 'not imported']),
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
    officialSite: z.object({ url: http, host: text }),
  }),
]);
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
  );
export type MboGroupDetail = z.infer<typeof mboGroupDetailSchema>;
export type MboOwnWorkRecord = z.infer<typeof mboOwnWorkRecordSchema>;
export type MboProposalFigure = z.infer<typeof figure>;
export type MboAttribution = NonNullable<MboOwnWorkRecord['attribution']>;
export type MboGroupDetailResult =
  | { status: 'ok'; detail: MboGroupDetail }
  | { status: 'not-found' }
  | { status: 'failed' };
