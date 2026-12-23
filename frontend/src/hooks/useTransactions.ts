'use client';

import { useEffect, useMemo, useState } from 'react';
import { queryOptions, useQueries } from '@tanstack/react-query';
import { checkVotingFees } from '@/lib/cardano/votingCenterFees';
import {
  findReceipt,
  type SentTransaction,
  type TransactionReceipt,
} from '@/lib/transactions/receipts';
import {
  isSettled,
  nextReading,
  SLOW_AFTER_MS,
  transactionView,
  type Reading,
  type TransactionView,
} from '@/lib/transactions/status';
import { getTransactionStatus } from '@/services/requests/getTransactionStatus';
import { responseStatus } from '@/services/requests/votingCenter';
import { useReceipts } from './useReceipts';

const WAITING_EVERY_MS = 5_000;
const CONFIRMING_EVERY_MS = 10_000;
const SLOW_EVERY_MS = 30_000;

export const chainKey = (hash: string) => ['transaction-status', hash] as const;
const feeKey = (hash: string) => ['transaction-fee-status', hash] as const;
const refusedState = (state?: string) =>
  state === 'rejected' || state === 'expired';

function pollEvery(reading: Reading | undefined, failed: boolean) {
  if (failed) return SLOW_EVERY_MS;
  if (isSettled(reading)) return false;
  if (reading?.answer.state === 'on_chain') return CONFIRMING_EVERY_MS;
  const missingFor = reading ? reading.checkedAt - reading.missingSince : 0;
  return missingFor >= SLOW_AFTER_MS ? SLOW_EVERY_MS : WAITING_EVERY_MS;
}

/** One poller per hash: every view that watches a transaction shares this query. */
const chainQuery = (hash: string, enabled: boolean) =>
  queryOptions<Reading>({
    queryKey: chainKey(hash),
    enabled,
    queryFn: async ({ signal, client }) => {
      const answer = await getTransactionStatus(hash, signal);
      const now = Date.now();
      return nextReading(
        client.getQueryData<Reading>(chainKey(hash)),
        answer,
        findReceipt(hash)?.sentAt ?? now,
        now,
      );
    },
    retry: false,
    staleTime: ({ state }) =>
      isSettled(state.data) ? Infinity : WAITING_EVERY_MS - 1_000,
    refetchInterval: ({ state }) =>
      pollEvery(state.data, state.status === 'error'),
  });

/**
 * The person's own fee record: the only source for rejected and expired. The
 * read also settles that record, so it runs until the service has an answer.
 */
const feeQuery = (hash: string, enabled: boolean) =>
  queryOptions({
    queryKey: feeKey(hash),
    enabled,
    queryFn: async () => {
      const answer = await checkVotingFees(hash);
      if (answer.txHash !== hash) throw new Error('transaction_mismatch');
      return answer.state;
    },
    retry: false,
    staleTime: WAITING_EVERY_MS - 1_000,
    refetchInterval: ({ state }) => {
      if (state.data === 'confirmed' || refusedState(state.data)) return false;
      const status = state.error && responseStatus(state.error);
      // Signed out, or another role: asking again changes nothing.
      if (status && status >= 400 && status < 500) return false;
      return CONFIRMING_EVERY_MS;
    },
  });

/** Moves while a transaction is held: nothing is read for it, so no read moves its clock. */
function useHeldClock(active: boolean) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), CONFIRMING_EVERY_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

type Watched = { tx: SentTransaction; receipt?: TransactionReceipt };

/** The live view of each transaction, in order. */
export function useTransactionViews(watched: Watched[]): TransactionView[] {
  const chain = useQueries({
    queries: watched.map(({ tx }) =>
      chainQuery(tx.hash, !tx.unsent && tx.handled !== 'refused'),
    ),
  });
  const fees = useQueries({
    queries: watched.map(({ tx, receipt }) =>
      feeQuery(
        tx.hash,
        Boolean(receipt?.fees && receipt.doneAt === undefined) &&
          !tx.unsent &&
          tx.handled !== 'refused',
      ),
    ),
  });
  const clock = useHeldClock(watched.some(({ tx }) => tx.unsent === 'held'));
  const now = Math.max(clock, ...chain.map(({ data }) => data?.checkedAt ?? 0));
  return watched.map(({ tx, receipt }, index) =>
    transactionView(tx, {
      reading: chain[index].data,
      // Asking again after a first failure is still an outage, not a fresh start.
      failed:
        chain[index].isError ||
        (!chain[index].data && chain[index].errorUpdateCount > 0),
      refused: refusedState(fees[index].data),
      sentAt: receipt?.sentAt,
      now,
    }),
  );
}

/** This browser's receipt for a hash, or just the hash for anyone else. */
export function useWatchedTransaction(hash: string) {
  const receipts = useReceipts();
  return useMemo(() => {
    const receipt = receipts.find(({ transactions }) =>
      transactions.some((tx) => tx.hash === hash),
    );
    const watched: Watched[] = receipt
      ? receipt.transactions.map((tx) => ({ tx, receipt }))
      : [{ tx: { hash } }];
    return { receipt, watched };
  }, [receipts, hash]);
}
