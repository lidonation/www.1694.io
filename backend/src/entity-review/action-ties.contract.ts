import { z } from 'zod';
import {
  AWARD_SOURCES,
  type AwardSource,
} from '../entity-registry/entity-awards.contract';
import {
  WORK_KINDS,
  type WorkKind,
} from '../entity-registry/entity-registry.schema';
import type { ReviewEntity } from './review-entity';

export const reviewTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(5000)
  .refine((v) => !v.includes('\0'));
const text = reviewTextSchema;
/** An https address without credentials; it is shown, never fetched. */
export const evidenceUrlSchema = z
  // Without `abort`, the check below would get text that is no address and throw.
  .url({ protocol: /^https$/, abort: true })
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return value.startsWith('https://') && !url.username && !url.password;
  });
const actionId = z.string().trim().min(1).max(128);
export const tieRequestIdSchema = z.uuid();
export const submitActionTieSchema = z.strictObject({
  actionId,
  statement: text,
  evidenceUrl: evidenceUrlSchema.optional(),
});
export type SubmitActionTie = z.infer<typeof submitActionTieSchema>;

const awardKeySchema = z.strictObject({
  source: z.enum(AWARD_SOURCES),
  id: z.string().trim().min(1).max(500),
});
const suggestWorkSchema = z.strictObject({
  kind: z.literal('suggest_work'),
  work: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('github_repository'),
      address: z.string().trim().min(1).max(2000),
    }),
    z.strictObject({
      kind: z.literal('leaderboard_app'),
      name: z.string().trim().min(1).max(200),
    }),
  ]),
  award: awardKeySchema.optional(),
  evidenceUrl: evidenceUrlSchema,
});
const reportLinkSchema = z.strictObject({
  kind: z.literal('report_link'),
  work: z.strictObject({
    kind: z.enum(WORK_KINDS),
    ref: z.string().min(1).max(200),
  }),
  award: awardKeySchema,
  evidenceUrl: evidenceUrlSchema,
});
export type SuggestWork = z.infer<typeof suggestWorkSchema>;
export type ReportLink = z.infer<typeof reportLinkSchema>;
export const submitTieRequestSchema = z.union([
  z.discriminatedUnion('kind', [suggestWorkSchema, reportLinkSchema]),
  submitActionTieSchema,
]);
export type SubmitTieRequest = z.infer<typeof submitTieRequestSchema>;

export const decideTieRequestSchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('tie'), reason: text.optional() }),
  z.strictObject({ decision: z.literal('refuse'), reason: text }),
]);
export type DecideTieRequest = z.infer<typeof decideTieRequestSchema>;
export const untieActionSchema = z.strictObject({ reason: text });
export type UntieAction = z.infer<typeof untieActionSchema>;
export const untieActionParamsSchema = z.object({ actionRef: actionId });

export type PendingActionTie = {
  id: string;
  submittedAt: string;
  action: { ref: string; id: string; title: string | null };
};
/** What a manager gets back for a request about work. */
export type SentWorkRequest = {
  id: string;
  kind: 'suggest_work' | 'report_link';
  submittedAt: string;
};
export type ReviewWorkRequest = SentWorkRequest & {
  entity: ReviewEntity;
  work: {
    kind: WorkKind;
    ref: string;
    title: string;
    /** The entity has it on record already. */
    listed: boolean;
    /** Other entities that hold it. Approving a suggestion then marks it shared. */
    otherEntities: Pick<ReviewEntity, 'id' | 'slug' | 'name'>[];
  };
  award: {
    title: string;
    /** Null when the entity no longer holds the award. */
    source: AwardSource | null;
    id: string;
    /** The link as it is on record now; null when there is none. */
    link: 'suggested' | 'confirmed' | null;
  } | null;
  evidenceUrl: string;
};
export type ReviewTieRequest = ReviewActionTie | ReviewWorkRequest;
export type ReviewActionTie = PendingActionTie & {
  kind: 'action';
  entity: ReviewEntity;
  action: PendingActionTie['action'] & {
    kind: string | null;
    submittedAt: string | null;
    authors: string[];
    tiedEntities: Pick<ReviewEntity, 'id' | 'slug' | 'name'>[];
  };
  statement: string;
  evidenceUrl: string | null;
  chain: { returnAddress: string | null; linkInForce: boolean };
};
