'use client';

import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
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
        className="size-[7px] shrink-0 rounded-full bg-current"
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
    open: <span className="size-[7px] rounded-full bg-current" />,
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

function useCatalystMoney() {
  const format = useFormatter();
  return (value: number, currency: CatalystProposal['currency']) => {
    if (currency === 'USD')
      return format.number(value, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      });
    const number = format.number(value, { maximumFractionDigits: 0 });
    return currency === 'USDM' ? `${number} USDM` : `₳${number}`;
  };
}

export function CatalystAmount({ proposal }: { proposal: CatalystProposal }) {
  const t = useCatalystTranslations();
  const formatMoney = useCatalystMoney();
  const money = (value: number) => formatMoney(value, proposal.currency);
  const caption =
    proposal.completion === 'did-not-finish' && proposal.paid !== null
      ? t('paidOf', { amount: money(proposal.amount) })
      : t(proposal.fundingStatus === 'funded' ? 'awarded' : 'requested');
  const shown =
    proposal.completion === 'did-not-finish' && proposal.paid !== null
      ? proposal.paid
      : proposal.amount;
  return (
    <span className="type-mono-small text-end whitespace-nowrap tabular-nums">
      {money(shown)}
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
    <span className={cx('flex flex-wrap gap-x-3.5 gap-y-1', className)}>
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
  const money = useCatalystMoney();
  if (summary.funding.length === 0) return null;
  const b = (chunks: ReactNode) => (
    <b className="text-text-primary font-mono font-semibold">{chunks}</b>
  );
  return (
    <div
      data-catalyst-funding
      className={cx(
        'type-caption text-text-secondary flex flex-col gap-2.5',
        className,
      )}
    >
      <p className="type-caption-strong text-text-primary">
        {t('fundingTitle', { count: summary.funded })}
      </p>
      <ul className="flex flex-col gap-3">
        {summary.funding.map((total) => {
          const share = total.awarded > 0 ? total.received / total.awarded : 0;
          return (
            <li
              key={total.currency}
              data-currency={total.currency}
              className="flex flex-col gap-1.5"
            >
              <span className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                <span>
                  {t.rich('awardedTotal', {
                    amount: money(total.awarded, total.currency),
                    b,
                  })}
                </span>
                <span>
                  {t.rich('receivedTotal', {
                    amount: money(total.received, total.currency),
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
