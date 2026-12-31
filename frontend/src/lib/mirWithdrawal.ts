import { z } from 'zod';

/** A payment made before governance, as the list of its cycle has it (#922). */
export const mirWithdrawalSchema = z.object({
  pot: z.enum(['treasury', 'reserves']),
  epoch: z.int().positive(),
  kind: z.enum(['transfer', 'round']),
  /** In no total and no count. */
  test: z.boolean(),
  /** In lovelace. */
  paid: z.string().regex(/^[1-9]\d*$/),
  recipients: z.object({ count: z.int().positive() }).nullable(),
  notes: z.array(z.object({ text: z.string() })),
  firstTransactionAt: z.iso.datetime(),
  lastTransactionAt: z.iso.datetime(),
});
export type MirWithdrawal = z.infer<typeof mirWithdrawalSchema>;

/** Null until somebody has checked what the payment was for. */
export const paymentLabelSchema = z
  .object({
    /** Null when we show sources and claim no purpose, as for October 2021. */
    purpose: z.string().nullable(),
    sources: z.array(z.object({ url: z.url({ protocol: /^https$/ }) })),
    readOn: z.iso.date(),
  })
  .nullable();
