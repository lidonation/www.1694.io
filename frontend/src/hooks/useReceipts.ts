'use client';

import { useSyncExternalStore } from 'react';
import {
  readReceipts,
  subscribeReceipts,
  type TransactionReceipt,
} from '@/lib/transactions/receipts';

const none: readonly TransactionReceipt[] = [];

/** In every page's bundle through the tracker, so it stays free of the poller. */
export const useReceipts = () =>
  useSyncExternalStore(subscribeReceipts, readReceipts, () => none);
