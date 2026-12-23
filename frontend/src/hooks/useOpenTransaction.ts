'use client';

import { useCallback } from 'react';
import {
  saveReceipt,
  transactionPath,
  type NewReceipt,
} from '@/lib/transactions/receipts';
import { useRouter } from '@/navigation';

/** Every flow ends here once its transaction is sent, or may have been. */
export function useOpenTransaction() {
  const { push } = useRouter();
  return useCallback(
    (receipt: NewReceipt) => {
      saveReceipt(receipt);
      push(transactionPath(receipt.transactions[0].hash));
    },
    [push],
  );
}
