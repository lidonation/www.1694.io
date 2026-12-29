'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link as ChainIcon } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Table } from '@/components/ui/Table';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { agreementProgress, type Agreement } from '@/lib/agreement';

/** An agreement is priced in ada or in US dollars; a dollar price is paid in the USDM token. */
const priceCurrency = (currency: Agreement['currency']) =>
  currency === 'ADA' ? 'ADA' : 'USD';

export function AgreementState({ agreement }: { agreement: Agreement }) {
  const t = useTranslations('agreements');
  const { state } = agreementProgress(agreement);
  return (
    <Badge kind={state === 'paid' ? 'success' : 'neutral'} outlined>
      {t(`state.${state}`)}
    </Badge>
  );
}

/** Says on a card that the money moved on chain, and when it last did. */
export function AgreementOnChain({ agreement }: { agreement: Agreement }) {
  const t = useTranslations('agreements');
  const { lastPaidOn } = agreementProgress(agreement);
  return (
    <p className="gap-space-2 flex items-start">
      <ChainIcon
        aria-hidden="true"
        data-chain-icon="linked"
        size={16}
        className="mt-space-1 shrink-0"
      />
      <span>
        {t.rich('onChain', {
          count: agreement.payments.length,
          date: () => <DateValue value={lastPaidOn} hideEpoch />,
        })}
      </span>
    </p>
  );
}

export function AgreementFigures({ agreement }: { agreement: Agreement }) {
  const t = useTranslations('agreements');
  const { paid } = agreementProgress(agreement);
  const facts: [string, ReactNode][] = [
    [
      t('total'),
      agreement.total === null ? (
        t('noTotal')
      ) : (
        <Money
          value={agreement.total}
          currency={priceCurrency(agreement.currency)}
        />
      ),
    ],
    [
      t('paid'),
      <Money key="paid" value={paid} currency={agreement.currency} />,
    ],
    [t('scope'), agreement.scope],
  ];
  return (
    <dl className="gap-space-3 flex flex-col">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="type-label text-text-secondary">{label}</dt>
          <dd className="type-body">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AgreementDetails({ agreement }: { agreement: Agreement }) {
  const t = useTranslations('agreements');
  const { currency, signedOn } = agreement;
  return (
    <section aria-label={t('title')} className="space-y-space-6">
      <div className="space-y-space-3">
        <h2 className="type-title-md">{t('title')}</h2>
        <AgreementState agreement={agreement} />
        <p>{agreement.summary}</p>
        {signedOn && (
          <p className="type-body-small text-text-secondary">
            {t.rich('signed', {
              date: () => <DateValue value={signedOn} hideEpoch />,
            })}
          </p>
        )}
        {agreement.note && (
          <p className="type-body-small text-text-secondary">
            {agreement.note}
          </p>
        )}
      </div>
      <AgreementFigures agreement={agreement} />
      <div className="space-y-space-3">
        <h3 className="type-title-sm">{t('payments')}</h3>
        <Table
          caption={t('payments')}
          rows={agreement.payments}
          getRowKey={(payment) => payment.transaction}
          columns={[
            {
              key: 'paidFor',
              header: t('paidFor'),
              cell: (payment) => (
                <span className="gap-space-1 flex flex-col">
                  {payment.note}
                  <ExplorerLink
                    kind="transaction"
                    id={payment.transaction}
                    label={t('transaction')}
                  />
                </span>
              ),
            },
            {
              key: 'date',
              header: t('date'),
              cell: (payment) => <DateValue value={payment.paidOn} hideEpoch />,
            },
            {
              key: 'treasury',
              header: t('treasury'),
              cell: (payment) => payment.treasury,
            },
            {
              key: 'amount',
              header: t('amount'),
              align: 'end',
              cell: (payment) => (
                <Money value={payment.amount} currency={currency} />
              ),
            },
          ]}
        />
      </div>
      {agreement.milestones.length > 0 && (
        <div className="space-y-space-3">
          <h3 className="type-title-sm">{t('milestones')}</h3>
          <Table
            caption={t('milestones')}
            rows={agreement.milestones.map((milestone, index) => ({
              ...milestone,
              // Two milestones can share a label and a date.
              id: String(index),
            }))}
            getRowKey={(milestone) => milestone.id}
            columns={[
              {
                key: 'milestone',
                header: t('milestone'),
                cell: (milestone) => milestone.label,
              },
              {
                key: 'due',
                header: t('due'),
                cell: (milestone) => (
                  <DateValue value={milestone.dueOn} hideEpoch />
                ),
              },
              {
                key: 'amount',
                header: t('amount'),
                align: 'end',
                cell: (milestone) => (
                  <Money
                    value={milestone.amount}
                    currency={priceCurrency(currency)}
                  />
                ),
              },
            ]}
          />
        </div>
      )}
    </section>
  );
}
