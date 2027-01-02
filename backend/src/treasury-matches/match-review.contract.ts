import { z } from 'zod';
import { pageNumber, pageSize } from '../common/validation';
import { entitySlugSchema } from '../entity-registry/entity-registry.schema';

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !v.includes('\0'));
const instanceId = z
  .string()
  .trim()
  .regex(
    /^[a-f0-9]{56}$/,
    'A contract ID has 56 characters, 0 to 9 and a to f',
  );
const decision = {
  /** Why the reviewer accepts the match, or removes it. Never public. */
  evidence: text(5000),
  /** The `revision` the reviewer read, so a decision never replaces one they have not seen. */
  revision: z.string().regex(/^[a-f0-9]{64}$/),
};
const MAX_ROWS = 50;

export const matchReviewPageSchema = z.object({
  page: pageNumber(1),
  pageSize: pageSize(24),
});
export type MatchReviewPageQuery = z.infer<typeof matchReviewPageSchema>;

export const decideMatchSchema = z.discriminatedUnion('tracking', [
  z.strictObject({
    tracking: z.literal('project'),
    projects: z
      .array(z.strictObject({ instanceId, projectId: text(200) }))
      .min(1)
      .max(MAX_ROWS),
    ...decision,
  }),
  z.strictObject({
    tracking: z.literal('contract'),
    instanceIds: z.array(instanceId).min(1).max(MAX_ROWS),
    ...decision,
  }),
  z.strictObject({ tracking: z.literal('wallet'), ...decision }),
  /** Removes the reviewed match, so the withdrawal waits for a review again. */
  z.strictObject({ tracking: z.literal('none'), ...decision }),
]);
export type DecideMatch = z.infer<typeof decideMatchSchema>;

/** Who received the money of one matched project or contract (#940). */
export const decideVendorSchema = z.strictObject({
  instanceId,
  /** Null for a contract without a project. */
  projectId: text(200).nullable(),
  /** The entity's slug. Null when we looked and found none. */
  vendor: entitySlugSchema.nullable(),
  ...decision,
});
export type DecideVendor = z.infer<typeof decideVendorSchema>;

export interface MatchRow {
  tracking: 'project' | 'contract' | 'wallet';
  /** Null for an ordinary wallet. */
  instanceId: string | null;
  /** Null unless `tracking` is `project`. */
  projectId: string | null;
  vendorName: string | null;
  vendorSlug: string | null;
  vendorEvidence: string | null;
  /** Null while the vendor is only suggested, or nobody has looked. */
  vendorReviewer: string | null;
  vendorReviewedOn: string | null;
  evidence: string;
  /** Both null for a suggestion. */
  reviewer: string | null;
  reviewedOn: string | null;
}

/** One enacted withdrawal in the queue. */
export interface MatchReviewSummary {
  ref: string;
  id: string;
  title: string | null;
  amountLovelace: string;
  enactedEpoch: number;
  /** Null when the gateway could not date the epoch. */
  enactedAt: string | null;
  /** The reviewed match; empty while the withdrawal waits. */
  matches: MatchRow[];
  suggestions: MatchRow[];
}

export interface MatchReviewPage {
  data: MatchReviewSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

/** A row as the history keeps it: with the vendor's ID, since a name can change. */
export interface RecordedMatch extends MatchRow {
  vendorEntityId: string | null;
}

export interface MatchChange {
  id: string;
  changedAt: string;
  reviewer: string;
  evidence: string;
  before: RecordedMatch[];
  after: RecordedMatch[];
}

/** What the database holds for one withdrawal; a decision answers with it. */
export interface MatchReviewState {
  matches: MatchRow[];
  suggestions: MatchRow[];
  revision: string;
  /** Newest first. */
  history: MatchChange[];
}

export interface MatchReviewDetail
  extends MatchReviewSummary, MatchReviewState {
  withdrawals: Array<{
    address: string;
    amountLovelace: string;
    isScript: boolean;
  }>;
  /** What earlier matches used, to pick from. Any other contract or project can be typed. */
  known: {
    contracts: Array<{
      instanceId: string;
      /** The title of the first withdrawal matched to it. */
      usedBy: string | null;
    }>;
    projects: Array<{ instanceId: string; projectId: string }>;
  };
}
