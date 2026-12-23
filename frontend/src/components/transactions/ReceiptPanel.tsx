'use client';

import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { cx, raisedPanel } from '@/components/ui/classes';
import { useAdaFormatter } from '@/components/formatting/Values';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type { TransactionReceipt } from '@/lib/transactions/receipts';
import type {
  TransactionSummary,
  TransactionView,
} from '@/lib/transactions/status';
import { lovelaceAsAda } from '@/lib/votingCenter';
import { ConfirmationBar } from './ConfirmationBar';
import { stateLook } from './stateLook';
import { TransactionLinks } from './TransactionLinks';
import { useTransactionText } from './useTransactionText';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-border-subtle flex justify-between gap-4 border-t py-2.5 first:border-t-0">
      <dt className="text-text-secondary shrink-0">{label}</dt>
      <dd className="min-w-0 text-end wrap-anywhere">{children}</dd>
    </div>
  );
}

type Role = Extract<
  TransactionReceipt['subject'],
  { kind: 'batch' | 'poll' }
>['role'];
/** A delegator session answers as the stakeholder it proves. */
const roleKey = (role: Role) => (role === 'delegator' ? 'stakeholder' : role);

/** What was signed. Rendered only from this browser's receipt. */
function SignedRows({ receipt }: { receipt: TransactionReceipt }) {
  const t = useTranslations('transactionPage');
  const r = useTranslations('transactionPage.receipt');
  const ada = useAdaFormatter();
  const { subject, transactions } = receipt;
  switch (subject.kind) {
    case 'poll':
      return (
        <>
          {subject.survey.title && (
            <Row label={r('survey')}>{subject.survey.title}</Row>
          )}
          <Row label={r('answeredAs')}>
            {t(`role.${roleKey(subject.role)}`)}
          </Row>
          {(subject.sealed || subject.answer) && (
            <Row label={r('answer')}>
              {subject.sealed ? r('sealed') : subject.answer}
            </Row>
          )}
        </>
      );
    case 'vote': {
      const choice = t(`choice.${subject.choice}`);
      return (
        <>
          <Row label={r('action')}>{subject.title}</Row>
          <Row label={r('votingAs')}>{t('role.drep')}</Row>
          <Row label={r('vote')}>
            {subject.rationale ? r('withRationale', { choice }) : choice}
          </Row>
        </>
      );
    }
    case 'batch':
      return (
        <>
          <Row label={t('chip.batch')}>
            {r('voteCount', {
              count: transactions.reduce(
                (sum, { actions }) => sum + (actions?.length ?? 0),
                0,
              ),
            })}
          </Row>
          <Row label={r('votingAs')}>{t(`role.${roleKey(subject.role)}`)}</Row>
        </>
      );
    case 'delegation':
      return (
        <>
          <Row label={r('newDrep')}>{subject.name}</Row>
          <Row label={r('before')}>{subject.previous ?? r('nobody')}</Row>
        </>
      );
    case 'registration':
      return (
        <>
          <Row label={r('drep')}>{subject.drepId}</Row>
          <Row label={r('deposit')}>
            {ada(lovelaceAsAda(subject.depositLovelace), 'signing')}
          </Row>
        </>
      );
    case 'retirement':
    case 'profile':
      return <Row label={r('drep')}>{subject.drepId}</Row>;
    case 'survey':
      return (
        <>
          <Row label={r('survey')}>{subject.title}</Row>
          <Row label={r('questions')}>{subject.questions}</Row>
        </>
      );
    case 'cancellation':
      return subject.survey.title ? (
        <Row label={r('survey')}>{subject.survey.title}</Row>
      ) : null;
    case 'rationale':
      return (
        <>
          <Row label={r('action')}>{subject.title}</Row>
          <Row label={r('vote')}>
            {t(
              `choice.${subject.choice.toLowerCase() as Lowercase<typeof subject.choice>}`,
            )}
          </Row>
        </>
      );
  }
}

function BatchRow({ view, index }: { view: TransactionView; index: number }) {
  const t = useTranslations('transactionPage');
  const { count } = useTransactionText();
  const { state } = view;
  const counted = state === 'block' || state === 'settled';
  return (
    <li className="border-border-subtle space-y-2 border-t py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <strong className="type-label">
          {t('receipt.numbered', { index: index + 1 })}
          {view.votes !== undefined && (
            <span className="text-text-secondary font-normal">
              {' · '}
              {t('receipt.voteCount', { count: view.votes })}
            </span>
          )}
        </strong>
        <span className={cx('type-body-small', stateLook[state].text)}>
          {counted ? count(view) : t(`status.${state}`)}
        </span>
      </div>
      <ConfirmationBar state={state} confirmations={view.confirmations} />
      <TransactionLinks
        hash={view.hash}
        explorer={
          state !== 'refused' && state !== 'dropped' && state !== 'held'
        }
      />
    </li>
  );
}

export function ReceiptPanel({
  receipt,
  summary,
  views,
}: {
  receipt?: TransactionReceipt;
  summary: TransactionSummary;
  views: TransactionView[];
}) {
  const t = useTranslations('transactionPage');
  const format = useFormatter();
  const { block, state } = summary;
  const single = views.length === 1;
  return (
    <section aria-labelledby="receipt-heading" className={raisedPanel}>
      <h2 id="receipt-heading" className="type-title-md mb-2">
        {t('receipt.title')}
      </h2>
      <dl className="type-body-small">
        {receipt && <SignedRows receipt={receipt} />}
        <Row label={t('receipt.network')}>
          <NetworkLabel network={CONFIGURED_NETWORK} />
        </Row>
        {single && block && (
          <>
            <Row label={t('receipt.block')}>
              {t('blockNumber', { height: block.height })}
            </Row>
            <Row label={t('receipt.time')}>
              <time dateTime={new Date(block.time * 1000).toISOString()}>
                {format.dateTime(new Date(block.time * 1000), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'UTC',
                })}{' '}
                UTC
              </time>
            </Row>
          </>
        )}
      </dl>
      {single ? (
        <div className="border-border-subtle border-t pt-2">
          <TransactionLinks
            hash={views[0].hash}
            explorer={state !== 'refused'}
          />
        </div>
      ) : (
        <ul>
          {views.map((view, index) => (
            <BatchRow key={view.hash} view={view} index={index} />
          ))}
        </ul>
      )}
    </section>
  );
}
