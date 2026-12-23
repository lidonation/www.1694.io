import { z } from 'zod';
import { CONFIGURED_NETWORK } from '@/constants/urls';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const isTransactionHash = (value: string) =>
  hash.safeParse(value).success;

/** The confirmation page of a transaction, without a locale. */
export const transactionPath = (txHash: string) => `/transactions/${txHash}`;

const governanceRole = z.enum([
  'drep',
  'spo',
  'committee',
  'delegator',
  'stakeholder',
  'keyholder',
]);
const surveyRef = z.object({
  tx: hash,
  index: z.number().int().nonnegative(),
  title: z.string().nullable(),
});

/** What the person signed. Only this browser holds it; the hash alone is public. */
const subject = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('poll'),
    survey: surveyRef,
    role: governanceRole,
    credential: z.string(),
    /** The chosen option, or null when the survey has more than one question. */
    answer: z.string().nullable(),
    sealed: z.boolean(),
  }),
  z.object({
    kind: z.literal('vote'),
    action: z.string(),
    title: z.string(),
    choice: z.enum(['yes', 'no', 'abstain']),
    rationale: z.boolean(),
    credential: z.string(),
  }),
  z.object({
    kind: z.literal('batch'),
    role: governanceRole,
    credential: z.string(),
  }),
  z.object({
    kind: z.literal('delegation'),
    target: z.string(),
    name: z.string(),
    previous: z.string().nullable(),
    stakeAddress: z.string(),
  }),
  z.object({
    kind: z.literal('registration'),
    drepId: z.string(),
    depositLovelace: z.string(),
  }),
  z.object({ kind: z.literal('retirement'), drepId: z.string() }),
  z.object({
    kind: z.literal('survey'),
    title: z.string(),
    questions: z.number().int().positive(),
  }),
  z.object({ kind: z.literal('cancellation'), survey: surveyRef }),
  z.object({
    kind: z.literal('profile'),
    drepId: z.string(),
    stakeAddress: z.string(),
    network: z.number().int(),
  }),
  z.object({
    kind: z.literal('rationale'),
    drepId: z.string(),
    action: z.string(),
    title: z.string(),
    choice: z.enum(['Yes', 'No', 'Abstain']),
    receiptKey: z.string(),
  }),
]);

const transaction = z.object({
  hash,
  /** The governance actions this transaction votes on. */
  actions: z.array(z.string()).optional(),
  /** `held` waits for an earlier transaction of its batch; `dropped` never left. */
  unsent: z.enum(['held', 'dropped']).optional(),
  /** The follow-up work for this outcome is done, so it never runs twice. */
  handled: z.enum(['landed', 'refused']).optional(),
});

const receipt = z.object({
  sentAt: z.number().int().positive(),
  transactions: z.array(transaction).min(1).max(100),
  /** The fee service keeps a record, so it can say rejected or expired. */
  fees: z.boolean(),
  subject,
  hidden: z.boolean().optional(),
  /** When the last state was reached; nothing is left to follow. */
  doneAt: z.number().optional(),
});

export type TransactionSubject = z.infer<typeof subject>;
export type TransactionKind = TransactionSubject['kind'];
export type SentTransaction = z.infer<typeof transaction>;
export type TransactionReceipt = z.infer<typeof receipt>;
export type NewReceipt = Pick<TransactionReceipt, 'subject'> &
  Partial<Pick<TransactionReceipt, 'fees'>> & {
    transactions: SentTransaction[];
  };

const key = `1694.transactions.v1:${CONFIGURED_NETWORK}`;
const changed = 'transaction-receipts';
const RETENTION_MS = 30 * 24 * 60 * 60_000;
const MAX_RECEIPTS = 50;
/** Long past every validity window, so a missing transaction is not worth following. */
const FOLLOW_MS = 24 * 60 * 60_000;

const none: readonly TransactionReceipt[] = [];
let cache: { raw: string; receipts: readonly TransactionReceipt[] } | undefined;
// The open tab keeps its receipts when storage is blocked or full.
let memory: string | undefined;

function parse(raw: string): readonly TransactionReceipt[] {
  try {
    const list = z.array(z.unknown()).parse(JSON.parse(raw));
    return list.flatMap((item) => {
      const parsed = receipt.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return none;
  }
}

/** Newest first. The same array comes back until something changes. */
export function readReceipts(): readonly TransactionReceipt[] {
  let raw = memory;
  try {
    raw ??= localStorage.getItem(key) ?? undefined;
  } catch {
    // Storage is blocked, so only this tab's memory counts.
  }
  if (!raw) return none;
  if (cache?.raw !== raw) cache = { raw, receipts: parse(raw) };
  return cache.receipts;
}

function write(receipts: readonly TransactionReceipt[]) {
  const oldest = Date.now() - RETENTION_MS;
  const raw = JSON.stringify(
    receipts.filter(({ sentAt }) => sentAt > oldest).slice(0, MAX_RECEIPTS),
  );
  try {
    localStorage.setItem(key, raw);
    memory = undefined;
  } catch {
    memory = raw;
  }
  window.dispatchEvent(new Event(changed));
}

export function subscribeReceipts(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(changed, listener);
  };
}

const has = (item: TransactionReceipt, txHash: string) =>
  item.transactions.some((tx) => tx.hash === txHash);

export const findReceipt = (txHash: string) =>
  readReceipts().find((item) => has(item, txHash));

/** A receipt is known by its first transaction. */
export const receiptId = ({ transactions }: TransactionReceipt) =>
  transactions[0].hash;

export function saveReceipt({ fees = false, ...value }: NewReceipt) {
  const parsed = receipt.safeParse({ ...value, fees, sentAt: Date.now() });
  // Already sent: a receipt that cannot be kept must not look like a failed send.
  if (!parsed.success) return;
  const saved = parsed.data;
  write([
    saved,
    ...readReceipts().filter((item) => !has(item, receiptId(saved))),
  ]);
}

export function updateReceipt(
  id: string,
  change: Pick<TransactionReceipt, 'hidden' | 'doneAt'>,
) {
  write(
    readReceipts().map((item) =>
      receiptId(item) === id ? { ...item, ...change } : item,
    ),
  );
}

export function updateTransaction(
  txHash: string,
  change: Pick<SentTransaction, 'unsent' | 'handled'>,
) {
  write(
    readReceipts().map((item) =>
      has(item, txHash)
        ? {
            ...item,
            transactions: item.transactions.map((tx) =>
              tx.hash === txHash ? { ...tx, ...change } : tx,
            ),
          }
        : item,
    ),
  );
}

/** The tracker says it is finished for this long, then goes away. */
export const FAREWELL_MS = 8_000;

/** Receipts still worth following, and those that finished a moment ago. */
export const followed = (
  receipts: readonly TransactionReceipt[],
  now = Date.now(),
) =>
  receipts.filter(({ sentAt, doneAt }) =>
    doneAt === undefined
      ? now - sentAt < FOLLOW_MS
      : now - doneAt < FAREWELL_MS,
  );

/** Sent and not seen on chain yet, so sending it again could spend twice. */
export const PENDING_GUARD_MS = 60 * 60_000;
export function pendingReceipt(
  receipts: readonly TransactionReceipt[],
  matches: (subject: TransactionSubject) => boolean,
  now = Date.now(),
) {
  return receipts.find(
    (item) =>
      now - item.sentAt < PENDING_GUARD_MS &&
      item.transactions.some((tx) => !tx.handled) &&
      matches(item.subject),
  );
}

/** Waits for the tracker to handle an outcome; undefined when none came in time. */
export function whenHandled(txHash: string, timeoutMs: number) {
  const outcome = () =>
    findReceipt(txHash)?.transactions.find(({ hash: id }) => id === txHash)
      ?.handled;
  return new Promise<SentTransaction['handled']>((resolve) => {
    const finish = () => {
      stop();
      clearTimeout(timer);
      resolve(outcome());
    };
    const stop = subscribeReceipts(() => {
      if (outcome()) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
    if (outcome()) finish();
  });
}

/** The newest vote sent from this browser on an action, once it is on chain. */
export function landedVote(
  receipts: readonly TransactionReceipt[],
  credential: string,
  action: string,
  now: number,
) {
  const newest = receipts.find(
    ({ subject, transactions }) =>
      (subject.kind === 'vote' || subject.kind === 'batch') &&
      subject.credential === credential &&
      transactions.some(({ actions }) => actions?.includes(action)),
  );
  if (
    newest?.subject.kind !== 'vote' ||
    newest.transactions[0].handled !== 'landed' ||
    now - newest.sentAt > PENDING_GUARD_MS
  )
    return undefined;
  return { hash: newest.transactions[0].hash, choice: newest.subject.choice };
}
