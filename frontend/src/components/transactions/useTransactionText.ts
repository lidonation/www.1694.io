import { useTranslations } from 'next-intl';
import type { TransactionReceipt } from '@/lib/transactions/receipts';
import {
  SETTLED_CONFIRMATIONS,
  type TransactionSummary,
  type TransactionView,
} from '@/lib/transactions/status';

/** The headline and the count line, shared by the page and the tracker. */
export function useTransactionText() {
  const t = useTranslations('transactionTracker');
  const title = (
    receipt: TransactionReceipt | undefined,
    summary: TransactionSummary,
  ) => {
    const { state, lost } = summary;
    if (state === 'checking' && receipt)
      return title(receipt, { ...summary, state: 'waiting' });
    if (state === 'checking' || state === 'unknown' || state === 'slow')
      return t(state);
    const step =
      state === 'block' || state === 'settled' || state === 'refused'
        ? state
        : 'waiting';
    if (!receipt) return t(`title.public.${step}`);
    const { subject, transactions } = receipt;
    if (subject.kind !== 'batch')
      return t(`title.${subject.kind}.${step}`, {
        name: subject.kind === 'delegation' ? subject.name : '',
      });
    if (lost.length && (step === 'block' || step === 'settled'))
      return t('title.batch.partial');
    return t(`title.batch.${step}`, {
      count: transactions.reduce(
        (sum, { actions }) => sum + (actions?.length ?? 0),
        0,
      ),
    });
  };
  const count = ({
    state,
    confirmations,
  }: Pick<TransactionView, 'state' | 'confirmations'>) => {
    const values = {
      count: confirmations,
      total: SETTLED_CONFIRMATIONS,
    };
    if (state === 'settled') return t('count.settled', values);
    if (state === 'refused' || state === 'dropped') return t('count.refused');
    // An outage keeps showing the last count.
    if (confirmations > 0) return t('count.block', values);
    return t(state === 'slow' ? 'count.slow' : 'count.waiting');
  };
  return { title, count };
}
