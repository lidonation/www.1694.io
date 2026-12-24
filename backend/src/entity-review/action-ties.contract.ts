import { z } from 'zod';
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
  .url({ protocol: /^https$/ })
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return value.startsWith('https://') && !url.username && !url.password;
  });
const actionId = z.string().trim().min(1).max(128);
export const tieRequestIdSchema = z.uuid();
export const submitTieRequestSchema = z.strictObject({
  actionId,
  statement: text,
  evidenceUrl: evidenceUrlSchema.optional(),
});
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
export type ReviewActionTie = PendingActionTie & {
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
