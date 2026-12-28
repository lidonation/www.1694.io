import { z } from 'zod';

const source = z.object({
  name: z.string(),
  url: z.string(),
  readAt: z.string(),
});

/** A contributor's agreement with a group that pays for finished work from its own treasuries. */
export const agreementSchema = z.object({
  summary: z.string(),
  scope: z.string(),
  currency: z.enum(['ADA', 'USDM']),
  total: z.number().nullable(),
  signedOn: z.string().nullable(),
  milestones: z.array(
    z.object({ label: z.string(), amount: z.number(), dueOn: z.string() }),
  ),
  payments: z
    .array(
      z.object({
        transaction: z.string(),
        paidOn: z.string(),
        amount: z.number(),
        treasury: z.string(),
        note: z.string(),
      }),
    )
    .min(1),
  note: z.string().nullable(),
  source,
});
export type Agreement = z.infer<typeof agreementSchema>;

export function agreementProgress({ payments, total }: Agreement) {
  const paid =
    Math.round(payments.reduce((sum, { amount }) => sum + amount, 0) * 100) /
    100;
  // Without a total, nobody can say that everything was paid.
  let state: 'paid' | 'part-paid' | 'no-total' = 'no-total';
  if (total !== null) state = paid < total ? 'part-paid' : 'paid';
  return {
    paid,
    state,
    lastPaidOn: payments.reduce(
      (last, { paidOn }) => (paidOn > last ? paidOn : last),
      '',
    ),
  };
}
