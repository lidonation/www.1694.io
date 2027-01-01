import { z } from 'zod';
import type { FundedEntities } from '../entity-registry/catalyst-funds.reader';
import type { PaymentLabel } from '../treasury-matches/payment-labels.contract';

const LARGE_PAYMENT = 1_000_000_000_000n;
/** The payment of October 2021, the only reserve payment whose wallets are shown (#922). */
const RESERVE_TRANSFER = 298;
/** The reserve test before it, which is listed and is in no total. */
const RESERVE_TEST = 297;

/** It aborts, so that the checks below never turn other text into a BigInt. */
const amount = z.string().regex(/^[1-9]\d{0,19}$/, { abort: true });
const count = z.number().int().positive();
const transactions = z
  .array(
    z.object({
      tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
      at: z.iso.datetime(),
    }),
  )
  .min(1);

const batchSchema = z
  .object({
    epoch: z.number().int().nonnegative(),
    pot: z.enum(['treasury', 'reserves']),
    paid: amount,
    recipients: count,
    /** Every payment of one million ada or more. */
    large_payments: z.array(
      z.object({
        stake_address: z.string().regex(/^stake(?:_test)?1[a-z0-9]{53}$/),
        amount: amount.refine((value) => BigInt(value) >= LARGE_PAYMENT),
        transactions,
      }),
    ),
    /** All other payments together, without their recipients. */
    small_payments: z
      .object({ recipients: count, amount, transactions })
      .nullable(),
  })
  .refine(
    ({ paid, recipients, large_payments: large, small_payments: small }) =>
      sum([...large, ...(small ? [small] : [])].map((part) => part.amount)) ===
        paid && large.length + (small?.recipients ?? 0) === recipients,
    'The parts of a batch do not add up to it',
  );
type Batch = z.infer<typeof batchSchema>;

/** The gateway's whole answer: one batch for each epoch and pot (infrastructure #135). */
export const batchesSchema = z
  .array(batchSchema)
  .refine(
    (batches) =>
      new Set(batches.map(({ pot, epoch }) => `${pot}-${epoch}`)).size ===
      batches.length,
    'A batch can be in the answer only once',
  );

/** One pot, one epoch and one kind. Amounts are in lovelace. */
export interface EarlyPayment {
  id: string;
  epoch: number;
  kind: 'transfer' | 'round';
  /** A test of the certificates. It is in no total. */
  test: boolean;
  firstPaidAt: string;
  lastPaidAt: string;
  paid: string;
  recipients: number;
  /** Large transfers only. Always empty for a round, whose recipients are never listed. */
  wallets: Array<{ stakeAddress: string; paid: string }>;
  transactions: Array<{ hash: string; at: string }>;
}

export interface LabelledPayment extends EarlyPayment {
  /** False also when `sources` has a report to read but no purpose of ours. */
  purposeConfirmed: boolean;
  purpose: string | null;
  catalystFunds: number[];
  entity: PaymentLabel['entity'];
  sources: PaymentLabel['sources'];
  sourcesReadOn: string | null;
}

/** The two pots are never added together, so no field has their sum (#922, R2). */
export interface EarlyTreasuryPayments {
  source: { name: string; readAt: string };
  treasury: PaymentGroup;
  reserves: PaymentGroup;
}

interface PaymentGroup {
  paid: string;
  /** One address paid in one epoch is one payment. */
  payments: number;
  entries: LabelledPayment[];
}

/**
 * A treasury transfer that a confirmed label ties to Project Catalyst funds. `paid` is the whole
 * transfer, also when it covered several funds: it is never split between them (#922, R25).
 */
export type CatalystTransfer = Pick<
  EarlyPayment,
  'id' | 'firstPaidAt' | 'paid' | 'transactions'
> & { funds: number[] };

export interface CatalystTransfers {
  transfers: CatalystTransfer[];
  /** Each fund of the transfers once, newest first. */
  funds: FundedEntities[];
}

export type PaymentsByPot = Record<Batch['pot'], EarlyPayment[]>;

/** The entries of each pot, newest first. The wallets of small and reserve recipients stop here. */
export function paymentsByPot(
  batches: Batch[],
  network: string | undefined,
): PaymentsByPot {
  const newestFirst = [...batches].sort((a, b) => b.epoch - a.epoch);
  const inPot = (pot: Batch['pot']) =>
    newestFirst.filter((batch) => batch.pot === pot);
  return {
    treasury: inPot('treasury').flatMap(treasuryEntries),
    reserves: inPot('reserves').map((batch) =>
      reserveEntry(batch, network === 'mainnet'),
    ),
  };
}

export function paymentGroup(
  entries: EarlyPayment[],
  labels: Map<string, PaymentLabel>,
): PaymentGroup {
  const counted = entries.filter(({ test }) => !test);
  return {
    paid: sum(counted.map(({ paid }) => paid)),
    payments: counted.reduce((total, entry) => total + entry.recipients, 0),
    entries: entries.map((entry) => {
      const label = labels.get(entry.id);
      const purpose = label?.purpose ?? null;
      return {
        ...entry,
        purposeConfirmed: purpose !== null,
        purpose,
        catalystFunds: label?.catalystFunds ?? [],
        entity: label?.entity ?? null,
        sources: label?.sources ?? [],
        sourcesReadOn: label?.readOn ?? null,
      };
    }),
  };
}

/** Rounds are left out: they paid voters, not the projects of the fund on their label. */
export const catalystTransfers = (
  entries: LabelledPayment[],
): CatalystTransfer[] =>
  entries
    .filter(
      ({ kind, catalystFunds }) => kind === 'transfer' && catalystFunds.length,
    )
    .map(({ id, firstPaidAt, paid, transactions, catalystFunds: funds }) => ({
      id,
      firstPaidAt,
      paid,
      transactions,
      funds,
    }));

function treasuryEntries(batch: Batch): EarlyPayment[] {
  const { large_payments: large, small_payments: small } = batch;
  return [
    ...(large.length
      ? [
          entry(batch, 'transfer', {
            paid: sum(large.map((payment) => payment.amount)),
            recipients: large.length,
            wallets: walletsOf(batch),
            transactions: large.flatMap((payment) => payment.transactions),
          }),
        ]
      : []),
    ...(small
      ? [
          entry(batch, 'round', {
            paid: small.amount,
            recipients: small.recipients,
            wallets: [],
            transactions: small.transactions,
          }),
        ]
      : []),
  ];
}

/** A reserve epoch is never split: a large reward in it can belong to a private person. */
function reserveEntry(batch: Batch, mainnet: boolean): EarlyPayment {
  const transfer = mainnet && batch.epoch === RESERVE_TRANSFER;
  return {
    ...entry(batch, transfer ? 'transfer' : 'round', {
      paid: batch.paid,
      recipients: batch.recipients,
      wallets: transfer ? walletsOf(batch) : [],
      transactions: [
        ...batch.large_payments.flatMap((payment) => payment.transactions),
        ...(batch.small_payments?.transactions ?? []),
      ],
    }),
    test: mainnet && batch.epoch === RESERVE_TEST,
  };
}

function entry(
  { pot, epoch }: Batch,
  kind: EarlyPayment['kind'],
  part: Pick<EarlyPayment, 'paid' | 'recipients' | 'wallets'> & {
    transactions: z.infer<typeof transactions>;
  },
): EarlyPayment {
  const unique = new Map(part.transactions.map((tx) => [tx.tx_hash, tx.at]));
  const listed = [...unique]
    .map(([hash, at]) => ({ hash, at }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {
    id: `mir-${pot}-${epoch}-${kind}`,
    epoch,
    kind,
    test: false,
    firstPaidAt: listed[0].at,
    lastPaidAt: listed[listed.length - 1].at,
    ...part,
    transactions: listed,
  };
}

const walletsOf = (batch: Batch): EarlyPayment['wallets'] =>
  batch.large_payments.map((payment) => ({
    stakeAddress: payment.stake_address,
    paid: payment.amount,
  }));

function sum(amounts: string[]): string {
  return amounts.reduce((total, value) => total + BigInt(value), 0n).toString();
}
