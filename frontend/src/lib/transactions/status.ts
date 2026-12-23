import type { SentTransaction } from './receipts';

/** Blocks deep enough to stop watching. A product threshold, not protocol finality. */
export const SETTLED_CONFIRMATIONS = 20;
export const SLOW_AFTER_MS = 5 * 60_000;
/** Vote transactions are built to expire in 5 minutes, so a held one is not sent after that. */
export const HELD_FOR_MS = 5 * 60_000;
/**
 * The sending tab marks a held transaction itself. This only covers a tab that
 * closed, so it leaves room for a send that started just before the limit.
 */
const HELD_LOST_AFTER_MS = HELD_FOR_MS + 60_000;

export type TransactionBlock = { hash: string; height: number; time: number };
export type ChainAnswer =
  | { state: 'not_found' }
  | { state: 'on_chain'; block: TransactionBlock; confirmations: number };
export type Reading = {
  answer: ChainAnswer;
  /** When the transaction was sent, or last seen before a rollback. */
  missingSince: number;
  checkedAt: number;
};

export type TransactionState =
  | 'checking'
  | 'unknown'
  | 'slow'
  | 'held'
  | 'waiting'
  | 'block'
  | 'settled'
  | 'refused'
  | 'dropped';

export type TransactionView = {
  hash: string;
  votes?: number;
  state: TransactionState;
  confirmations: number;
  block?: TransactionBlock;
};

export function nextReading(
  previous: Reading | undefined,
  answer: ChainAnswer,
  sentAt: number,
  now: number,
): Reading {
  const rolledBack =
    answer.state === 'not_found' && previous?.answer.state === 'on_chain';
  return {
    answer,
    missingSince: rolledBack ? now : (previous?.missingSince ?? sentAt),
    checkedAt: now,
  };
}

export const isSettled = (reading: Reading | undefined) =>
  reading?.answer.state === 'on_chain' &&
  reading.answer.confirmations >= SETTLED_CONFIRMATIONS;

export function transactionView(
  tx: SentTransaction,
  {
    reading,
    failed,
    refused,
    sentAt,
    now,
  }: {
    reading?: Reading;
    /** The latest chain read did not get an answer. */
    failed: boolean;
    /** The fee service says the network refused it, or it expired. */
    refused: boolean;
    sentAt?: number;
    now: number;
  },
): TransactionView {
  const answer = reading?.answer;
  const seen =
    answer?.state === 'on_chain'
      ? {
          block: answer.block,
          confirmations: Math.min(answer.confirmations, SETTLED_CONFIRMATIONS),
        }
      : { confirmations: 0 };
  const state = (): TransactionState => {
    if (isSettled(reading)) return 'settled';
    if (tx.unsent === 'dropped') return 'dropped';
    if (tx.unsent === 'held')
      return sentAt !== undefined && now - sentAt > HELD_LOST_AFTER_MS
        ? 'dropped'
        : 'held';
    // The fee service alone is not enough: the chain has to agree it is missing.
    if (tx.handled === 'refused' || (refused && answer?.state === 'not_found'))
      return 'refused';
    if (failed) return 'unknown';
    if (!reading) return 'checking';
    if (answer?.state === 'on_chain') return 'block';
    return reading.checkedAt - reading.missingSince >= SLOW_AFTER_MS
      ? 'slow'
      : 'waiting';
  };
  return {
    hash: tx.hash,
    ...(tx.actions && { votes: tx.actions.length }),
    state: state(),
    ...seen,
  };
}

const order: TransactionState[] = [
  'checking',
  'unknown',
  'slow',
  'held',
  'waiting',
  'block',
  'settled',
];
/** It will not reach the chain. */
export const isLost = ({ state }: TransactionView) =>
  state === 'refused' || state === 'dropped';

export type TransactionSummary = Omit<TransactionView, 'state'> & {
  state: Exclude<TransactionState, 'held' | 'dropped'>;
  /** Transactions that did not reach the chain, beside the headline ones. */
  lost: TransactionView[];
  /** Every transaction has its last state. */
  final: boolean;
};

/** The headline follows the least advanced transaction that can still land. */
export function summarize(views: TransactionView[]): TransactionSummary {
  const failed = views.filter(isLost);
  const live = views.filter((view) => !isLost(view));
  const final = live.every(({ state }) => state === 'settled');
  if (!live.length)
    return { ...failed[0], state: 'refused', lost: failed, final };
  const least = live.reduce((a, b) => {
    const gap = order.indexOf(b.state) - order.indexOf(a.state);
    return gap < 0 || (gap === 0 && b.confirmations < a.confirmations) ? b : a;
  });
  const { state } = least;
  return {
    ...least,
    state: state === 'held' || state === 'dropped' ? 'waiting' : state,
    lost: failed,
    final,
  };
}
