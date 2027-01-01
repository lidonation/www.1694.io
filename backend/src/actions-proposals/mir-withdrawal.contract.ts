import { z } from 'zod';

const text = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const lovelace = z.string().regex(/^(0|[1-9]\d{0,19})$/);
const amount = lovelace.refine((value) => value !== '0', 'Nothing was paid');
const epoch = z.int().positive();
const balance = z.object({ epoch, lovelace }).nullable();
const sum = (values: string[]) =>
  values.reduce((total, value) => total + BigInt(value), 0n);

export const mirWithdrawalId =
  /^mir-(treasury|reserves)-([1-9]\d*)-(transfer|round)$/;

/**
 * One payment, or one round of small ones, made with MIR certificates before governance (#922).
 * It is closed history, frozen from the chain. All amounts are lovelace. A fact that nobody found
 * is null, but a record needs its transactions and both amounts.
 */
export const mirWithdrawalSchema = z
  .strictObject({
    pot: z.enum(['treasury', 'reserves']),
    epoch,
    kind: z.enum(['transfer', 'round']),
    /** In no total and no count. */
    test: z.boolean(),
    spendableEpoch: epoch.nullable(),
    certified: amount,
    paid: amount,
    notPaid: z
      .strictObject({
        reason: z.enum(['deregistered', 'replaced']),
        payments: z.int().positive(),
        lovelace: amount,
      })
      .nullable(),
    recipients: z
      .strictObject({
        count: z.int().positive(),
        smallest: amount,
        median: amount,
        largest: amount,
      })
      .nullable(),
    /** Only of a transfer: the people who received small payments are never listed. */
    wallets: z.array(
      z.strictObject({
        stakeAddress: z.string().regex(/^stake1[a-z0-9]+$/),
        paid: amount,
      }),
    ),
    potBalance: z.strictObject({ before: balance, after: balance }),
    notes: z.array(z.strictObject({ text, transactions: z.int().positive() })),
    signedBy: z.array(
      z.strictObject({
        key: z.string().regex(/^[a-f0-9]{56}$/),
        /** Null until a public source names the holder. */
        holder: text.nullable(),
      }),
    ),
    transactions: z
      .array(
        z.strictObject({
          hash,
          time: z.iso.datetime(),
          certificates: z.int().positive(),
          /** Only the part that belongs to this withdrawal. */
          certified: lovelace,
          paid: lovelace,
          /** The other withdrawal that the transaction pays. */
          alsoIn: z.string().regex(mirWithdrawalId).optional(),
        }),
      )
      .min(1),
    source: z.strictObject({ name: text, url: z.url(), readAt: z.iso.date() }),
  })
  .superRefine((withdrawal, ctx) => {
    const refuse = (message: string) =>
      ctx.addIssue({ code: 'custom', message });
    const { transactions, wallets, notPaid } = withdrawal;
    const certified = BigInt(withdrawal.certified);
    const paid = BigInt(withdrawal.paid);
    if (new Set(transactions.map((t) => t.hash)).size !== transactions.length)
      refuse('A transaction is listed twice');
    if (sum(transactions.map((t) => t.paid)) !== paid)
      refuse('The transactions do not add up to the amount paid');
    if (sum(transactions.map((t) => t.certified)) !== certified)
      refuse('The transactions do not add up to the amount certified');
    if (certified - paid !== BigInt(notPaid?.lovelace ?? 0))
      refuse('The amount that was not paid does not explain the difference');
    if (withdrawal.kind === 'round' && wallets.length)
      refuse('The recipients of small payments are never listed');
    if (wallets.length && sum(wallets.map((w) => w.paid)) !== paid)
      refuse('The wallets do not add up to the amount paid');
  });
export type MirWithdrawal = z.infer<typeof mirWithdrawalSchema>;

export type PotTotal = { paid: string; withdrawals: number };

/** What one pot paid. There is no sum of both pots, because the reserves are not the treasury. */
export function potTotal(
  rows: readonly { mirWithdrawal?: MirWithdrawal }[],
  pot: MirWithdrawal['pot'],
): PotTotal {
  const counted = rows.flatMap(({ mirWithdrawal: w }) =>
    w && w.pot === pot && !w.test ? [w.paid] : [],
  );
  return { paid: String(sum(counted)), withdrawals: counted.length };
}

/** When the first and the last transaction of a withdrawal were made. All times are UTC. */
export function withdrawalDates({
  transactions,
}: Pick<MirWithdrawal, 'transactions'>) {
  const times = transactions.map(({ time }) => time).sort();
  return {
    firstTransactionAt: times[0],
    lastTransactionAt: times[times.length - 1],
  };
}

/** The list of a cycle leaves the transactions out: one withdrawal has 322. */
export function listedWithdrawal(record: MirWithdrawal) {
  const { transactions, ...withdrawal } = record;
  return {
    ...withdrawal,
    ...withdrawalDates(record),
    transactionCount: transactions.length,
  };
}
