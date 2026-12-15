import { z } from 'zod';

const receiptId = z.uuidv4();
const text = (max: number, forbidden: RegExp) =>
  z
    .string()
    .max(max)
    .trim()
    .min(1)
    .refine((value) => !forbidden.test(value));

export const feedbackInput = z.strictObject({
  receiptId,
  kind: z.enum(['bug', 'feature']),
  title: text(120, /[\p{Cc}\p{Cf}\u2028\u2029]/u),
  details: text(4000, /[^\P{Cc}\t\n\r]|\p{Cf}/u),
});
export const feedbackLookup = z.strictObject({ receiptId });
export type FeedbackInput = z.infer<typeof feedbackInput>;
export type FeedbackKind = FeedbackInput['kind'];
export type FeedbackReceipt =
  | { state: 'confirmed'; iid: number; url: string }
  | { state: 'checking' | 'retryable' | 'missing' };
export type FeedbackCounts = Record<
  'total' | 'open' | 'closed' | 'bug' | 'feature',
  number
>;
export type FeedbackMetrics =
  | { state: 'disabled' | 'unavailable' }
  | {
      state: 'available' | 'stale';
      observedAt: string;
      counts: FeedbackCounts;
    };
