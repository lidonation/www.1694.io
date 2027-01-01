import { z } from 'zod';

const lovelace = z.string().regex(/^(0|[1-9]\d*)$/);
const amount = z.string().regex(/^[1-9]\d*$/);
const epoch = z.int().positive();

/** What the list and the page of a payment made before governance share (#922). */
const withdrawal = z.object({
  pot: z.enum(['treasury', 'reserves']),
  epoch,
  kind: z.enum(['transfer', 'round']),
  /** In no total and no count. */
  test: z.boolean(),
  /** In lovelace. */
  paid: amount,
});

/** The withdrawal as the list of its cycle has it. */
export const mirWithdrawalSchema = withdrawal.extend({
  recipients: z.object({ count: z.int().positive() }).nullable(),
  notes: z.array(z.object({ text: z.string() })),
  firstTransactionAt: z.iso.datetime(),
  lastTransactionAt: z.iso.datetime(),
});
export type MirWithdrawal = z.infer<typeof mirWithdrawalSchema>;

const balance = z.object({ epoch, lovelace }).nullable();

/** The whole record, for the page of one withdrawal. A fact that nobody found is null. */
export const mirWithdrawalRecordSchema = withdrawal.extend({
  spendableEpoch: epoch.nullable(),
  certified: amount,
  notPaid: z
    .object({
      reason: z.enum(['deregistered', 'replaced']),
      payments: z.int().positive(),
      lovelace: amount,
    })
    .nullable(),
  recipients: z
    .object({
      count: z.int().positive(),
      smallest: amount,
      median: amount,
      largest: amount,
    })
    .nullable(),
  /** Only of a transfer: the people who received small payments are never listed. */
  wallets: z.array(z.object({ stakeAddress: z.string(), paid: amount })),
  potBalance: z.object({ before: balance, after: balance }),
  notes: z.array(
    z.object({ text: z.string(), transactions: z.int().positive() }),
  ),
  signedBy: z.array(
    z.object({ key: z.string(), holder: z.string().nullable() }),
  ),
  transactions: z
    .array(
      z.object({
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        time: z.iso.datetime(),
        certificates: z.int().positive(),
        /** Only the part that belongs to this withdrawal. */
        paid: lovelace,
        /** The ID of the other withdrawal that the transaction pays. */
        alsoIn: z.string().optional(),
      }),
    )
    .min(1),
});
export type MirWithdrawalRecord = z.infer<typeof mirWithdrawalRecordSchema>;

/** Null until somebody has checked what the payment was for. */
export const paymentLabelSchema = z
  .object({
    /** Null when we show sources and claim no purpose, as for October 2021. */
    purpose: z.string().nullable(),
    sources: z.array(z.object({ url: z.url({ protocol: /^https$/ }) })),
    readOn: z.iso.date(),
  })
  .nullable();

/** The label with who checked it, for the page of one withdrawal. */
export const paymentLabelRecordSchema = paymentLabelSchema
  .unwrap()
  .extend({
    sources: z.array(
      z.object({ url: z.url({ protocol: /^https$/ }), supports: z.string() }),
    ),
    /** The Project Catalyst funds that the payment was for. */
    catalystFunds: z.array(z.int().positive()),
    reviewer: z.string(),
    reviewedOn: z.iso.date(),
  })
  .nullable();
export type PaymentLabelRecord = NonNullable<
  z.infer<typeof paymentLabelRecordSchema>
>;

type Named = Pick<MirWithdrawal, 'pot' | 'kind' | 'epoch'>;

/** The key of the neutral name in `proposalCards.withdrawal.names`. */
export const withdrawalName = ({ pot, kind }: Omit<Named, 'epoch'>) =>
  pot === 'reserves' && kind === 'transfer' ? 'presale' : kind;

/** What an ID such as `mir-treasury-278-round` says, or null for any other ID. */
export function parseWithdrawalId(id: string): Named | null {
  const [, pot, epochText, kind] =
    /^mir-(treasury|reserves)-([1-9]\d*)-(transfer|round)$/.exec(id) ?? [];
  if (!pot) return null;
  return {
    pot: pot as Named['pot'],
    kind: kind as Named['kind'],
    epoch: Number(epochText),
  };
}

/** The first and the last day (UTC) on which a transaction was made. */
export function transactionPeriod(
  transactions: MirWithdrawalRecord['transactions'],
) {
  const times = transactions.map(({ time }) => time).sort();
  return { first: times[0], last: times[times.length - 1] };
}

/** The part of the balance that was paid, from 0 to 1. Null when no balance is on record. */
export function shareOfBalance({
  paid,
  potBalance: { before },
}: Pick<MirWithdrawalRecord, 'paid' | 'potBalance'>) {
  const held = Number(before?.lovelace ?? 0);
  return held > 0 ? Number(paid) / held : null;
}
