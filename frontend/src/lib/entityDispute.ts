import { z } from 'zod';

export const disputeLimits = {
  text: 10_000,
  email: 254,
  bodyBytes: 32_768,
} as const;

export const disputeSubjects = [
  'wrong_managers',
  'wrong_detail',
  'wrong_wallet',
  'wrong_attribution',
  'other',
] as const;
export type DisputeSubject = (typeof disputeSubjects)[number];
export const entityDisputeSchema = z
  .object({
    subject: z.enum(disputeSubjects),
    text: z
      .string()
      .min(1)
      .max(disputeLimits.text)
      .refine(
        (value) =>
          value.trim().length > 0 &&
          Array.from(value).every((character) => {
            const code = character.codePointAt(0)!;
            return (
              ((code >= 32 && code !== 127) || [9, 10, 13].includes(code)) &&
              !(code >= 0xd800 && code <= 0xdfff)
            );
          }),
      ),
    email: z.email().max(disputeLimits.email),
  })
  .superRefine((value, context) => {
    if (
      new TextEncoder().encode(JSON.stringify(value)).length >
      disputeLimits.bodyBytes
    )
      context.addIssue({
        code: 'custom',
        path: ['text'],
        message: 'Request too large',
      });
  });
export type EntityDisputeInput = z.infer<typeof entityDisputeSchema>;
export type EntityDisputeResult =
  | { status: 'sent'; reference: string }
  | { status: 'rate-limited'; retryAfterSeconds: number | null }
  | { status: 'failed' };
export const disputeReceiptSchema = z.object({
  reference: z
    .string()
    .regex(/^dsp_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
});
export function disputeSubject(value: unknown): DisputeSubject | undefined {
  return disputeSubjects.find((subject) => subject === value);
}
