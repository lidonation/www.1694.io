import { z } from 'zod';

const text = z.string().trim().min(1);
const source = z.object({ name: text, url: z.url(), readAt: z.iso.date() });
const amount = z.number().finite().positive();

/** A contributor's agreement with a group that pays for finished work from its own treasuries. */
export const agreementSchema = z.object({
  summary: text,
  /** The part of the budget the work belongs to. */
  scope: text,
  /** Every amount in this block is in this currency. */
  currency: z.enum(['ADA', 'USDM']),
  /** What the agreement is worth in full; null when no single total was read. */
  total: amount.nullable(),
  signedOn: z.iso.date().nullable(),
  milestones: z.array(z.object({ label: text, amount, dueOn: z.iso.date() })),
  payments: z
    .array(
      z.object({
        transaction: text.regex(/^[a-f0-9]{64}$/),
        paidOn: z.iso.date(),
        amount,
        /** The treasury that paid, which can differ from the scope of the work. */
        treasury: text,
        note: text,
      }),
    )
    .min(1),
  note: text.nullable(),
  source,
});
export type Agreement = z.infer<typeof agreementSchema>;

export const agreementPaid = (agreement: Pick<Agreement, 'payments'>) =>
  Math.round(
    agreement.payments.reduce((sum, { amount }) => sum + amount, 0) * 100,
  ) / 100;
