'use client';

import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Money, moneyValues } from '@/components/formatting/Money';
import { badgeClass } from '@/components/ui/Badge';
import { cx } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { statusClasses } from '@/components/ui/statusClasses';
import type {
  CatalystProposal,
  CatalystProposals,
} from '@/lib/catalystProposals';
import './catalyst.css';

const useCatalystTranslations = () => useTranslations('catalystProposals');
export { useCatalystTranslations };

export function CatalystLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const t = useCatalystTranslations();
  const height = { sm: 'h-[18px]', md: 'h-6', lg: 'h-[22px]' }[size];
  return (
    <span className="inline-flex shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed vector mark, nothing to optimise */}
      <img
        src="/images/catalyst-explorer/logo-light.svg"
        alt={t('logo')}
        className={cx(height, 'w-auto [[data-theme=dark]_&]:hidden')}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed vector mark, nothing to optimise */}
      <img
        src="/images/catalyst-explorer/logo-dark.svg"
        alt={t('logo')}
        className={cx(height, 'hidden w-auto [[data-theme=dark]_&]:block')}
      />
    </span>
  );
}

const fundingKind = {
  funded: 'success',
  over_budget: 'warning',
  pending: 'info',
} as const;

export function FundingBadge({
  status,
}: {
  status: CatalystProposal['fundingStatus'];
}) {
  const t = useCatalystTranslations();
  const kind =
    status in fundingKind
      ? fundingKind[status as keyof typeof fundingKind]
      : null;
  return (
    <span
      data-funding-status={status}
      className={cx(
        badgeClass,
        kind ? statusClasses[kind] : 'bg-surface-sunken text-text-secondary',
      )}
    >
      <span
        aria-hidden="true"
        className="rounded-pill size-[7px] shrink-0 bg-current"
      />
      {t(`fundingStatus.${status}`)}
    </span>
  );
}

export function CompletionBadge({ proposal }: { proposal: CatalystProposal }) {
  const t = useCatalystTranslations();
  const { completion, paused } = proposal;
  const label = t(`completion.${completion}`);
  const mark: Record<CatalystProposal['completion'], ReactNode> = {
    completed: <Icon name="check" size={16} />,
    open: <span className="rounded-pill size-[7px] bg-current" />,
    'did-not-finish': <Icon name="x" size={16} />,
    'not-started': null,
  };
  return (
    <span
      data-completion={completion}
      title={completion === 'not-started' ? t('notStartedHint') : undefined}
      className={cx(
        badgeClass,
        completion === 'completed' &&
          'border-status-success text-status-success border',
        completion === 'open' && 'border-status-info text-status-info border',
        completion === 'did-not-finish' && statusClasses.danger,
        completion === 'not-started' &&
          'border-border-control text-text-secondary border border-dashed',
      )}
    >
      {mark[completion] && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 [&>svg]:size-3"
        >
          {mark[completion]}
        </span>
      )}
      {paused ? t('pausedSuffix', { label }) : label}
    </span>
  );
}

export function CatalystAmount({ proposal }: { proposal: CatalystProposal }) {
  const t = useCatalystTranslations();
  const money = (value: number) =>
    ({ value, currency: proposal.currency, context: 'whole' }) as const;
  const caption =
    proposal.completion === 'did-not-finish' && proposal.paid !== null
      ? t.rich('paidOf', moneyValues({ amount: money(proposal.amount) }))
      : t(proposal.fundingStatus === 'funded' ? 'awarded' : 'requested');
  const shown =
    proposal.completion === 'did-not-finish' && proposal.paid !== null
      ? proposal.paid
      : proposal.amount;
  return (
    <span className="type-mono-small text-end whitespace-nowrap tabular-nums">
      {/* The whole tile is a link, which cannot hold another tab stop. */}
      <Money {...money(shown)} tooltip={false} />
      <span className="type-caption text-text-secondary block font-sans">
        {caption}
      </span>
    </span>
  );
}

export function CompletionCounts({
  summary,
  className,
}: {
  summary: CatalystProposals['summary'];
  className?: string;
}) {
  const t = useCatalystTranslations();
  const b = (chunks: ReactNode) => (
    <b className="font-mono font-semibold">{chunks}</b>
  );
  return (
    <span
      className={cx('gap-x-space-4 gap-y-space-1 flex flex-wrap', className)}
    >
      <span className="text-status-success">
        <span aria-hidden="true">✓ </span>
        {t.rich('completedCount', { count: summary.completed, b })}
      </span>
      <span className="text-status-info">
        {t.rich('openCount', { count: summary.open, b })}
      </span>
      <span className="text-status-danger">
        <span aria-hidden="true">✕ </span>
        {t.rich('didNotFinishCount', { count: summary.didNotFinish, b })}
      </span>
    </span>
  );
}

/** What funded proposals were awarded against what they have received, per currency. */
export function FundingTotals({
  summary,
  className,
}: {
  summary: CatalystProposals['summary'];
  className?: string;
}) {
  const t = useCatalystTranslations();
  const format = useFormatter();
  if (summary.funding.length === 0) return null;
  const b = (chunks: ReactNode) => (
    <b className="text-text-primary font-mono font-semibold">{chunks}</b>
  );
  return (
    <div
      data-catalyst-funding
      className={cx(
        'type-caption text-text-secondary gap-space-3 flex flex-col',
        className,
      )}
    >
      <p className="type-caption-strong text-text-primary">
        {t('fundingTitle', { count: summary.funded })}
      </p>
      <ul className="gap-space-3 flex flex-col">
        {summary.funding.map((total) => {
          const share = total.awarded > 0 ? total.received / total.awarded : 0;
          return (
            <li
              key={total.currency}
              data-currency={total.currency}
              className="gap-space-2 flex flex-col"
            >
              <span className="gap-x-space-4 gap-y-space-1 flex flex-wrap justify-between">
                <span>
                  {t.rich('awardedTotal', {
                    ...moneyValues({
                      amount: {
                        value: total.awarded,
                        currency: total.currency,
                        context: 'whole',
                      },
                    }),
                    b,
                  })}
                </span>
                <span>
                  {t.rich('receivedTotal', {
                    ...moneyValues({
                      amount: {
                        value: total.received,
                        currency: total.currency,
                        context: 'whole',
                      },
                    }),
                    share: format.number(share, {
                      style: 'percent',
                      maximumFractionDigits: 0,
                    }),
                    b,
                  })}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="rounded-pill bg-surface-sunken block h-1.5 overflow-hidden"
              >
                <span
                  className="rounded-pill block h-full bg-(--cx)"
                  style={{ width: `${Math.min(share, 1) * 100}%` }}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
