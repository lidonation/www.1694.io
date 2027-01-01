import { z } from 'zod';
import { decisionMechanismSchema } from './decisionMechanism';
import { mandateActionField } from './mandateAction';
import type { CycleProposalList } from './cycleProposalList';

const text = z.string().min(1);
const asset = text.regex(
  /^\/images\/funding-groups\/[a-z0-9-]+\.(png|svg|webp)$/,
);
const http = z
  .url()
  .refine((v) => ['https:', 'http:'].includes(new URL(v).protocol));
const source = z.object({
  key: text,
  label: text,
  url: http,
  readAt: z.iso.date(),
});
// Spec 09: Cardano Builder DAO reports its distribution per round, so its
// cards name the round and its figures compare both round summaries.
export const BUILDER_DAO_GROUP = 'cardano-builder-dao';
export const BUILDER_DAO_ROUNDS = ['round-1', 'round-2'] as const;
export const cycleState = z.enum(['not-started', 'open', 'closed', 'ongoing']);
export const fundingGroupSchema = z.object({
  slug: text,
  name: text,
  kindLabel: text,
  fundingModel: z.enum(['per-proposal', 'lump-sum']).optional(),
  description: text,
  logo: z.object({
    light: asset,
    dark: asset,
    icon: asset.nullable(),
    lightTreatment: text,
    darkTreatment: text,
  }),
  participation: z.object({ label: text, url: http }).nullable(),
  relatedOrganisation: z
    .object({ name: text, relation: text, url: http })
    .nullable(),
  cycles: z.array(
    z.object({
      slug: text,
      label: text,
      state: cycleState,
      position: z.number(),
      round: z.enum(['vote', 'grant']).optional(),
      hasRecords: z.boolean(),
    }),
  ),
  defaultCycle: text.nullable(),
  filters: z.array(
    z.object({
      key: text,
      label: text,
      values: z.array(z.object({ value: text, label: text })),
    }),
  ),
  mechanism: decisionMechanismSchema,
  sources: z.array(source),
  reportedFigures: z
    .array(
      z.object({
        metric: text,
        value: z.union([z.string(), z.number().nonnegative().finite()]),
        sourceName: text,
        url: http,
        readAt: z.iso.date(),
        mark: text,
      }),
    )
    .optional(),
});
// Budget proposals use processes, not every identity in the shared directory.
const noProcessGroupSchema = fundingGroupSchema.extend({
  fundingModel: z.literal('not-applicable'),
  fundingModelReason: text,
  logo: fundingGroupSchema.shape.logo.nullable(),
  mechanism: z.null(),
  cycles: z.array(z.never()).max(0),
  defaultCycle: z.null(),
  filters: z.array(z.never()).max(0),
  reportedFigures: z.array(z.never()).max(0),
});
// Withdrawals made before governance: rounds that recorded payments, never a vote.
const historicalGroupSchema = fundingGroupSchema.extend({
  fundingModel: z.literal('not-applicable'),
  fundingModelReason: text,
  logo: z.null(),
  mechanism: decisionMechanismSchema.extend({
    kind: z.literal('genesis-keys'),
  }),
  cycles: z
    .array(
      fundingGroupSchema.shape.cycles.element.extend({
        round: z.literal('record'),
      }),
    )
    .min(1),
});
const directoryEntriesSchema = z.array(
  z.union([fundingGroupSchema, noProcessGroupSchema, historicalGroupSchema]),
);
const cataloguePosition = (entry: unknown) =>
  typeof entry === 'object' &&
  entry !== null &&
  'position' in entry &&
  typeof entry.position === 'number'
    ? entry.position
    : Number.MAX_SAFE_INTEGER;
const byCataloguePosition = (a: unknown, b: unknown) =>
  cataloguePosition(a) - cataloguePosition(b);
// Accept legacy arrays during rollout; both paths validate every menu entry.
export const proposalFundingGroupsSchema = z
  .union([
    directoryEntriesSchema,
    z
      .object({
        total: z.number().int().nonnegative(),
        count: z.number().int().nonnegative(),
        // The directory sorts by name; the menu keeps the catalogue's order.
        entries: z.preprocess(
          (value) =>
            Array.isArray(value) ? value.toSorted(byCataloguePosition) : value,
          directoryEntriesSchema,
        ),
      })
      .transform(({ entries }) => entries),
  ])
  .transform((groups) =>
    groups.filter((g): g is FundingGroup => g.mechanism !== null),
  );
export const fundingCycleSchema = z.object({
  mandateAction: mandateActionField.optional(),
  group: z.union([
    fundingGroupSchema.omit({ cycles: true, defaultCycle: true }),
    historicalGroupSchema.omit({ cycles: true, defaultCycle: true }),
  ]),
  cycle: z.object({
    slug: text,
    label: text,
    state: cycleState,
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    dateMeaning: text,
    snapshot: z
      .union([
        z.object({
          id: text,
          epoch: z.number().int().nonnegative(),
          capturedAt: text,
          source: text,
        }),
        z.object({
          id: text,
          capturedAt: text,
          source: z.literal('ekklesia'),
          basis: z.literal('certified').optional(),
          certifiedAt: z.iso.datetime(),
          certifiedVersion: z.number().int().positive(),
          fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
          powers: z.enum(['captured', 'powers_missing', 'historical']),
        }),
        // A legacy ballot Ekklesia closed with final results but never certified.
        z.object({
          capturedAt: text,
          source: z.literal('ekklesia'),
          basis: z.literal('legacy-final'),
          resultsUpdatedAt: z.iso.datetime().nullable(),
          fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
          powers: z.literal('historical'),
        }),
      ])
      .nullable()
      .optional(),
    steps: z.array(z.object({ key: text, label: text })).optional(),
    sources: z.array(source),
  }),
});
export type FundingGroup =
  z.infer<typeof fundingGroupSchema> | z.infer<typeof historicalGroupSchema>;
export type FundingCycle = z.infer<typeof fundingCycleSchema>['cycle'];
export type ProposalFrameSeed = {
  query: string;
  groups?: FundingGroup[];
  detail?: z.infer<typeof fundingCycleSchema>;
  result?: CycleProposalList;
};

/**
 * Catalogue treatments are editorial prose ("Official white file on fixed dark
 * neutral plate"); a light-mode logo that needs a dark plate says so there.
 */
export function logoPlate(treatment: string): 'dark' | 'light' {
  return /\bdark\b[^.]*\b(plate|tile)\b/i.test(treatment) ? 'dark' : 'light';
}
