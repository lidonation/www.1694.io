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
  more: text(2000, /[^\P{Cc}\t\n\r]|\p{Cf}/u).optional(),
  page: text(500, /[\s\p{Cc}\p{Cf}]/u).optional(),
  followUp: z
    .strictObject({
      email: z.string().max(254).trim().pipe(z.email()),
      resendKey: z.uuidv4(),
    })
    .optional(),
  // Hidden from people; only a script fills it.
  website: z.string().max(2000).default(''),
  formToken: z.string().max(200).default(''),
  turnstile: z.string().max(2048).default(''),
});
export const feedbackLookup = z.strictObject({ receiptId });
export const feedbackResend = z.strictObject({
  receiptId,
  resendKey: z.uuidv4(),
});
export const feedbackMailToken = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const feedbackIssueEvent = z.object({
  object_kind: z.literal('issue'),
  project: z.object({ path_with_namespace: z.string().max(255) }),
  object_attributes: z.object({
    iid: z.int().positive().max(2147483647),
    confidential: z.boolean(),
    updated_at: z.string().max(40),
    action: z.enum(['close', 'reopen']),
  }),
});
export type FeedbackSubmission = z.infer<typeof feedbackInput>;
export type FeedbackInput = Omit<
  FeedbackSubmission,
  'website' | 'formToken' | 'turnstile'
>;
export type FeedbackKind = FeedbackInput['kind'];
export type FeedbackReceipt =
  | { state: 'confirmed'; iid: number; url?: string }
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
