'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useReceipts } from '@/hooks/useReceipts';
import {
  FAREWELL_MS,
  followed,
  transactionPath,
} from '@/lib/transactions/receipts';
import { usePathname } from '@/navigation';

const TrackerPanel = dynamic(() =>
  import('./TrackerPanel').then((module) => module.TrackerPanel),
);

/** Follows sent transactions on every page. Loads nothing until there is one. */
export function TransactionTracker() {
  const all = useReceipts();
  const pathname = usePathname();
  const current = followed(all);
  // An old one is picked up again when its page is open, to finish its follow-up.
  const receipts = all.filter(
    (item) =>
      current.includes(item) ||
      item.transactions.some(
        ({ hash, handled }) => !handled && pathname === transactionPath(hash),
      ),
  );
  const [, setTick] = useState(0);
  const lastDone = Math.max(0, ...receipts.map(({ doneAt }) => doneAt ?? 0));
  // Nothing else renders this again once the last transaction has finished.
  useEffect(() => {
    if (!lastDone) return;
    const timer = setTimeout(() => setTick((tick) => tick + 1), FAREWELL_MS);
    return () => clearTimeout(timer);
  }, [lastDone]);
  return receipts.length ? <TrackerPanel receipts={receipts} /> : null;
}
