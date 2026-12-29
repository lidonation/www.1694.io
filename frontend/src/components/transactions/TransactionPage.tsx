'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { cx, raisedPanel } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { retryPath, useNextSteps } from '@/hooks/useNextSteps';
import {
  useTransactionViews,
  useWatchedTransaction,
} from '@/hooks/useTransactions';
import {
  isLost,
  SETTLED_CONFIRMATIONS,
  summarize,
} from '@/lib/transactions/status';
import { ChainTrack } from './ChainTrack';
import { ConfirmationBar } from './ConfirmationBar';
import { NextSteps } from './NextSteps';
import { ReceiptPanel } from './ReceiptPanel';
import { stateLook } from './stateLook';
import { useTransactionText } from './useTransactionText';

/**
 * One transaction, live. Anyone with the link sees the chain facts; what was
 * signed comes only from the receipt in the browser that signed it.
 */
export function TransactionPage({ hash }: { hash: string }) {
  const t = useTranslations('transactionPage');
  const format = useFormatter();
  const text = useTransactionText();
  const { receipt, watched } = useWatchedTransaction(hash);
  const views = useTransactionViews(watched);
  const summary = summarize(views);
  const { state, confirmations, lost } = summary;
  const landed = state === 'block' || state === 'settled';
  const refused = state === 'refused';
  const steps = useNextSteps(receipt, landed);
  const kind = receipt?.subject.kind ?? 'public';
  const look = stateLook[state];
  const title = text.title(receipt, summary);
  const values = { count: confirmations };
  // The words change for a reader who sent nothing.
  const body =
    !receipt && (state === 'block' || state === 'settled' || state === 'slow')
      ? t(`publicBody.${state}`, values)
      : t(`body.${state}`, values);
  const kept =
    receipt &&
    refused &&
    (kind === 'vote' ||
      kind === 'batch' ||
      kind === 'survey' ||
      kind === 'cancellation' ||
      // A keyholder has no account to keep the answers in.
      (receipt.subject.kind === 'poll' && receipt.subject.role !== 'keyholder'))
      ? t(`kept.${kind as 'poll'}`)
      : undefined;
  const retry = receipt && retryPath(receipt);
  const heading = landed ? 'next' : 'while';
  return (
    <div
      data-transaction-state={state}
      className="base_container py-space-6 gap-space-6 flex min-w-0 flex-col"
    >
      <header className="gap-space-3 flex flex-col items-start">
        <p
          className={cx(
            'type-label gap-space-2 inline-flex items-center',
            look.text,
          )}
        >
          <span
            className={
              look.spin ? 'inline-flex motion-safe:animate-spin' : 'inline-flex'
            }
          >
            <Icon name={look.icon} size={20} />
          </span>
          {t(`status.${state}`)}
        </p>
        {/* Changes with the state, never with one more confirmation. */}
        <div aria-live="polite">
          <h1 className="type-title-xl text-balance wrap-anywhere">{title}</h1>
        </div>
        <p className="type-body-large text-text-secondary max-w-[60ch]">
          {body} {kept}
        </p>
        {state === 'unknown' && confirmations > 0 && (
          <p className="type-body-small text-text-secondary">
            {t('lastKnown', { status: text.count(summary) })}
          </p>
        )}
        {refused && retry && (
          <div className="mt-space-2">
            <Button href={retry}>
              {t(kind === 'batch' ? 'retry.ballot' : 'retry.sign')}
            </Button>
          </div>
        )}
      </header>
      {!refused && lost.length > 0 && (
        <Alert
          kind="danger"
          title={text.count({ state: 'dropped', confirmations: 0 })}
        >
          {t('lost', {
            count: lost.length,
            list: format.list(
              views.flatMap((view, index) =>
                isLost(view) ? [String(index + 1)] : [],
              ),
              { type: 'conjunction' },
            ),
          })}
        </Alert>
      )}
      <section
        aria-label={t('progress')}
        className={cx(raisedPanel, 'md:p-space-6')}
      >
        <ChainTrack kind={kind} summary={summary} />
        <div className="type-body-small mt-space-5 mb-space-2 gap-space-4 flex justify-between">
          <strong className="tabular-nums">{text.count(summary)}</strong>
          {!refused && (
            <span className="text-text-secondary">
              {t('settledAt', { total: SETTLED_CONFIRMATIONS })}
            </span>
          )}
        </div>
        <ConfirmationBar state={state} confirmations={confirmations} />
      </section>
      <div
        className={cx(
          'gap-space-6 grid min-w-0 items-start',
          receipt &&
            !refused &&
            'lg:gap-space-7 lg:grid-cols-[minmax(0,1fr)_25rem]',
        )}
      >
        {receipt && !refused && (
          <section aria-labelledby="next-heading" className="min-w-0">
            <h2 id="next-heading" className="type-title-md mb-space-3">
              {t(`heading.${heading}`)}
            </h2>
            {!landed && (
              <p className="text-text-secondary mb-space-3 max-w-[58ch]">
                {t('leave')}
              </p>
            )}
            {steps.length > 0 && <NextSteps steps={steps} />}
          </section>
        )}
        <ReceiptPanel receipt={receipt} summary={summary} views={views} />
      </div>
    </div>
  );
}
