import { z } from 'zod';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';
import { entitySlugSchema } from '../entity-registry/entity-registry.schema';
import type { ReviewEntity } from '../entity-review/review-entity';

export const disputeSubjects = [
  'wrong_managers',
  'wrong_detail',
  'wrong_wallet',
  'wrong_attribution',
  'other',
] as const;
const plainText = z
  .string()
  .min(1)
  .max(10000)
  .refine(
    (value) =>
      value.trim().length > 0 &&
      Array.from(value).every((character) => {
        const code = character.codePointAt(0);
        return (
          ((code >= 32 && code !== 127) || [9, 10, 13].includes(code)) &&
          !(code >= 0xd800 && code <= 0xdfff)
        );
      }),
    'Non-blank plain text required',
  );
export const disputeBodySchema = z.object({
  locale: messageLocaleSchema.optional(),
  subject: z.enum(disputeSubjects),
  text: plainText,
  email: z.email().max(254),
  // Reserved for the declined-claim flow; unavailable until #508 can verify ownership.
  claimId: z.string().min(1).max(200).optional(),
});
export const disputeSlugSchema = entitySlugSchema.max(200);
export const disputeReferenceSchema = z
  .string()
  .regex(/^dsp_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
export const disputeQueueSchema = z.object({
  state: z.enum(['open', 'closed']).default('open'),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});
/** Closed with a change or with none; the person who raised it reads the words either way. */
export const closeDisputeSchema = z.object({
  changed: z.boolean(),
  words: plainText,
});
export type CloseDispute = z.infer<typeof closeDisputeSchema>;
export type DisputeInput = z.infer<typeof disputeBodySchema>;
export type DisputeQueue = z.infer<typeof disputeQueueSchema>;
export type DisputeReceipt = { reference: string };
export type DisputeRow = {
  reference: string;
  entityId: string;
  network: string;
  subject: DisputeInput['subject'];
  text: string;
  email: string;
  account: string | null;
  state: 'open' | 'closed';
  submittedAt: string;
  closedAt: string | null;
  outcome: string | null;
  /** Null while open, and for a dispute closed before this was recorded. */
  changed: boolean | null;
};
export type ReviewDispute = DisputeRow & { entity: ReviewEntity };

/** Review responses carry escaped plain text, never HTML or Markdown. */
export function escapeDisputeText(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}
