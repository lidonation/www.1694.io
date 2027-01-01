'use client';
import { useId } from 'react';
import { useFormatter } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { recordHandoff } from '@/lib/external/recordHandoff';
import type { MirWithdrawal } from '@/lib/mirWithdrawal';
import { proposalCycleHref } from '@/lib/proposalDetail';
import type { CycleProposal } from '@/services/requests/getActionsProposals';
import { useProposalCardTranslations } from './useProposalCardTranslations';

type Row = CycleProposal & { mirWithdrawal: MirWithdrawal };
type Label = NonNullable<CycleProposal['paymentLabel']>;

export const isMirWithdrawal = (row: CycleProposal): row is Row =>
  Boolean(row.mirWithdrawal);

function PaidOn({ withdrawal }: { withdrawal: MirWithdrawal }) {
  const { firstTransactionAt: first, lastTransactionAt: last } = withdrawal;
  const day = (time: string) => time.slice(0, 10);
  return (
    <>
      <DateValue value={day(first)} hideEpoch />
      {day(first) !== day(last) && (
        <>
          {' – '}
          <DateValue value={day(last)} hideEpoch />
        </>
      )}
    </>
  );
}

/** The sources of a checked label. Without a purpose of ours, they are all we show (#922, R3). */
function Sources({
  label,
  notes,
}: {
  label: Label;
  notes: MirWithdrawal['notes'];
}) {
  const t = useProposalCardTranslations();
  const reported = label.purpose === null;
  return (
    <div className="type-body-small text-text-secondary gap-space-1 flex flex-col items-start">
      {reported &&
        notes.map(({ text }) => (
          <p key={text}>
            {t('withdrawal.note')}:{' '}
            <code lang="en" translate="no" className="wrap-anywhere">
              {text}
            </code>
          </p>
        ))}
      {label.sources.map(({ url }) => {
        const host = new URL(url).hostname.replace(/^www\./, '');
        const handoff = recordHandoff(url, host);
        return (
          handoff && (
            <ExternalLink
              key={url}
              handoff={handoff}
              label={reported ? t('withdrawal.report') : host}
            />
          )
        );
      })}
      {reported && <p>{t('withdrawal.commissioned')}</p>}
      <p>
        {t.rich('withdrawal.sourceRead', {
          date: () => <DateValue value={label.readOn} hideEpoch />,
        })}
      </p>
    </div>
  );
}

export function MirWithdrawalCard({ proposal }: { proposal: Row }) {
  const t = useProposalCardTranslations();
  const format = useFormatter();
  const titleId = useId();
  const { mirWithdrawal: withdrawal, paymentLabel } = proposal;
  const { pot, kind, epoch, recipients } = withdrawal;
  const reserves = pot === 'reserves';
  const neutralName = reserves && kind === 'transfer' ? 'presale' : kind;
  const title =
    paymentLabel?.purpose ?? t(`withdrawal.names.${neutralName}`, { epoch });
  const fact = 'type-label text-text-secondary';
  return (
    <article
      aria-labelledby={titleId}
      data-proposal-card
      data-withdrawal-card
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 focus-within:outline-focus-ring relative flex h-full min-w-0 flex-col border wrap-anywhere focus-within:outline-2 focus-within:outline-offset-2 [&_a]:relative [&_a]:z-10"
    >
      <header className="gap-space-3 flex min-w-0 flex-col">
        <div className="gap-space-2 flex flex-wrap empty:hidden">
          {withdrawal.test && (
            <Badge kind="neutral">{t('withdrawal.test')}</Badge>
          )}
          {!paymentLabel && (
            <Badge kind="neutral" outlined mark="ring">
              {t('withdrawal.unconfirmed')}
            </Badge>
          )}
          {paymentLabel?.purpose && (
            <Badge kind="neutral" outlined mark="tick">
              {t('withdrawal.confirmed')}
            </Badge>
          )}
        </div>
        <h3
          id={titleId}
          lang={paymentLabel?.purpose ? 'en' : undefined}
          className="type-title-sm"
        >
          {title}
        </h3>
        <p className="type-body-small text-text-secondary">
          {t('withdrawal.approved')}
        </p>
      </header>
      <dl className="gap-space-3 grid grid-cols-2">
        <div>
          <dt className={fact}>{t('paid')}</dt>
          <dd className="type-body">
            <Money lovelace={withdrawal.paid} />
          </dd>
        </div>
        <div>
          <dt className={fact}>{t('withdrawal.date')}</dt>
          <dd className="type-body">
            <PaidOn withdrawal={withdrawal} />
          </dd>
        </div>
        <div>
          <dt className={fact}>{t('withdrawal.recipients')}</dt>
          <dd className="type-body">
            {recipients
              ? format.number(recipients.count)
              : t('withdrawal.notOnRecord')}
          </dd>
        </div>
        <div>
          <dt className={fact}>{t('withdrawal.pot')}</dt>
          <dd className="type-body">{t(`withdrawal.${pot}`)}</dd>
        </div>
      </dl>
      {reserves && (
        <p className="type-body-small text-text-secondary">
          {t('withdrawal.fromReserves')}
          {withdrawal.test && <> {t('withdrawal.notCounted')}</>}
        </p>
      )}
      {paymentLabel && (
        <Sources label={paymentLabel} notes={withdrawal.notes} />
      )}
      <footer className="mt-auto [&>a]:static! [&>a]:min-h-11 [&>a]:after:absolute [&>a]:after:inset-0">
        <Link
          href={proposalCycleHref(proposal.id, proposal.group, proposal.cycle)}
          aria-label={t('withdrawal.viewName', { title })}
          arrow
        >
          {t('withdrawal.view')}
        </Link>
      </footer>
    </article>
  );
}
