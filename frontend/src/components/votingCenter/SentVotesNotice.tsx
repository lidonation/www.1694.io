'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { cx } from '@/components/ui/classes';
import { statusClasses } from '@/components/ui/statusClasses';
import { transactionExplorerUrl } from '@/lib/external/urls';
import type { SigningTransaction } from './roleSigning.types';

/** Shown on the ballot once a signed batch is sent, until the voter dismisses it. */
export function SentVotesNotice({
  transactions,
  onDismiss,
}: {
  transactions: readonly SigningTransaction[];
  onDismiss: () => void;
}) {
  const t = useTranslations('votingCenter.sentVotes');
  const votes = transactions.reduce((sum, tx) => sum + tx.votes.length, 0);
  const onChain =
    transactions.length > 0 &&
    transactions.every((tx) => tx.state === 'confirmed');
  const failed = transactions.some(
    (tx) => tx.state === 'rejected' || tx.state === 'expired',
  );
  const heading = useRef<HTMLParagraphElement>(null);
  // The signing page that held focus is gone; land keyboard users on the outcome.
  useEffect(() => heading.current?.focus(), []);
  return (
    <section
      aria-label={t('label')}
      className={cx(
        'type-body-small flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 wrap-anywhere',
        statusClasses[failed ? 'warning' : 'success'],
      )}
    >
      <div className="flex min-w-0 flex-col gap-1" role="status">
        <p ref={heading} tabIndex={-1} className="font-semibold">
          {t('title', { count: votes })}
        </p>
        <p>{failed ? t('failed') : onChain ? t('onChain') : t('confirming')}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {transactions.map((tx, i) => (
            <li key={tx.txHash}>
              <Link href={transactionExplorerUrl(tx.txHash)} external>
                {t('view', { index: i + 1, total: transactions.length })}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <Button variant="text" onClick={onDismiss}>
        {t('dismiss')}
      </Button>
    </section>
  );
}
