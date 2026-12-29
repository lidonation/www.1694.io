'use client';

import { useEffect, useRef } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { Link } from '@/components/ui/Link';
import { useTransactionViews } from '@/hooks/useTransactions';
import {
  transactionLanded,
  transactionRefused,
} from '@/lib/transactions/effects';
import {
  receiptId,
  transactionPath,
  updateReceipt,
  updateTransaction,
  type TransactionReceipt,
} from '@/lib/transactions/receipts';
import {
  summarize,
  type TransactionSummary,
  type TransactionView,
} from '@/lib/transactions/status';
import { usePathname } from '@/navigation';
import { ConfirmationBar } from './ConfirmationBar';
import { stateLook } from './stateLook';
import { useTransactionText } from './useTransactionText';

type Item = {
  receipt: TransactionReceipt;
  views: TransactionView[];
  summary: TransactionSummary;
};

function useItems(receipts: readonly TransactionReceipt[]): Item[] {
  const watched = receipts.flatMap((receipt) =>
    receipt.transactions.map((tx) => ({ tx, receipt })),
  );
  const views = useTransactionViews(watched);
  return receipts.map((receipt) => {
    const own = views.filter((_, index) => watched[index].receipt === receipt);
    return { receipt, views: own, summary: summarize(own) };
  });
}

/** Runs each transaction's follow-up once, wherever the person is on the site. */
function useFollowUp(items: Item[]) {
  const client = useQueryClient();
  const running = useRef(new Set<string>());
  useEffect(() => {
    for (const { receipt, views } of items)
      for (const [index, tx] of receipt.transactions.entries()) {
        if (tx.handled || running.current.has(tx.hash)) continue;
        const { state } = views[index];
        if (state === 'refused') {
          transactionRefused(client, receipt, tx);
          updateTransaction(tx.hash, { handled: 'refused' });
        } else if (state === 'block' || state === 'settled') {
          running.current.add(tx.hash);
          void transactionLanded(client, receipt, tx)
            // The transaction is on chain whether or not this tidying worked.
            .catch(() => undefined)
            .then(() => {
              updateTransaction(tx.hash, { handled: 'landed' });
              running.current.delete(tx.hash);
            });
        }
      }
  });
}

export function TrackerPanel({
  receipts,
}: {
  receipts: readonly TransactionReceipt[];
}) {
  const t = useTranslations('transactionTracker');
  const text = useTransactionText();
  const pathname = usePathname();
  const items = useItems(receipts);
  useFollowUp(items);

  const open = (item: Item) =>
    item.receipt.transactions.some(
      ({ hash }) => pathname === transactionPath(hash),
    );
  useEffect(() => {
    for (const item of items) {
      const { receipt, views, summary } = item;
      const finished =
        receipt.doneAt === undefined &&
        summary.final &&
        receipt.transactions.every(
          (tx, index) => tx.handled || views[index].state === 'dropped',
        );
      // A refusal waits until the person has seen its page.
      if (!finished || (summary.lost.length > 0 && !open(item))) continue;
      updateReceipt(receiptId(receipt), {
        doneAt: Date.now(),
        ...(open(item) && { hidden: true }),
      });
    }
  });

  const shown = items.filter((item) => !item.receipt.hidden && !open(item));
  if (!shown.length) return null;
  const least = summarize(shown.map(({ summary }) => summary));
  const lead =
    shown.length === 1
      ? shown[0]
      : { ...shown[0], summary: { ...least, lost: [] } };
  const several = shown.length > 1;
  const { summary } = lead;
  const look = stateLook[summary.state];
  const title = several
    ? t('several', { count: shown.length })
    : text.title(lead.receipt, summary);
  const pageOf = ({ receipt }: Item) => transactionPath(receiptId(receipt));
  return (
    // Sticky, not fixed: at the end of the page it rests below the footer.
    <div className="tx-tracker p-space-3 md:p-space-5 pointer-events-none sticky z-20 flex justify-end print:hidden">
      <section
        aria-label={t('label')}
        className="border-border-subtle bg-surface-raised rounded-large pointer-events-auto w-full max-w-100 border shadow-lg"
      >
        <div className="gap-space-3 py-space-3 ps-space-4 pe-space-2 flex items-start">
          <span
            className={cx(
              'mt-0.5 inline-flex',
              look.text,
              look.spin && 'motion-safe:animate-spin',
            )}
          >
            <Icon name={look.icon} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p role="status" className="type-label wrap-anywhere">
              {title}
            </p>
            <p className="type-body-small text-text-secondary tabular-nums">
              {text.count(summary)}
            </p>
          </div>
          <IconButton
            icon="x"
            label={t('hide')}
            tooltipSide="left"
            onClick={() => {
              for (const { receipt } of shown)
                updateReceipt(receiptId(receipt), { hidden: true });
            }}
          />
        </div>
        <div className="px-space-4 pb-space-3">
          <ConfirmationBar
            state={summary.state}
            confirmations={summary.confirmations}
          />
          {several ? (
            <Collapsible className="mt-space-2">
              <CollapsibleTrigger
                className={cx(
                  'type-label text-action-primary rounded-small min-h-11 cursor-pointer underline underline-offset-4',
                  focusRing,
                )}
              >
                {t('showAll')}
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <ul className="space-y-space-3 pb-space-1 max-h-[40vh] overflow-y-auto">
                  {shown.map((item) => (
                    <li key={receiptId(item.receipt)}>
                      <Link href={pageOf(item)}>
                        {text.title(item.receipt, item.summary)}
                      </Link>
                      <p className="type-caption text-text-secondary tabular-nums">
                        {text.count(item.summary)}
                      </p>
                    </li>
                  ))}
                </ul>
              </CollapsiblePanel>
            </Collapsible>
          ) : (
            <span className="mt-space-1 inline-flex min-h-11 items-center">
              <Link href={pageOf(lead)}>{t('open')}</Link>
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
