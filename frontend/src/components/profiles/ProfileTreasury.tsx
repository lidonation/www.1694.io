'use client';
import { Money } from '@/components/formatting/Money';
import { useRef, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { InfoBubble } from '@/components/ui/InfoBubble';
import type { DRepProfileMetrics } from '../../../types/profile-api';

const parts = ['yes', 'no', 'abstained_or_not_voted'] as const;
const strokes = [
  'stroke-status-success',
  'stroke-status-danger',
  'stroke-text-secondary',
];

export function ProfileTreasury({
  treasury,
}: {
  treasury?: DRepProfileMetrics['treasury'];
}) {
  const t = useTranslations('profilePublic');
  const locale = useLocale();
  const card = useRef<HTMLElement>(null);
  const totals = treasury?.reason === null ? treasury.totals : null;
  const valid =
    totals &&
    parts.every(
      (key) =>
        /^\d+$/.test(totals[key]?.amount_lovelace ?? '') &&
        Number.isSafeInteger(totals[key]?.count) &&
        totals[key].count >= 0,
    );
  const amounts = valid
    ? parts.map((key) => BigInt(totals[key].amount_lovelace))
    : [];
  const sum = amounts.reduce((total, value) => total + value, BigInt(0));
  const count = valid
    ? parts.reduce((total, key) => total + totals[key].count, 0)
    : 0;
  // Share in hundredths of a percent, rounded half up (2 of 3 is 66.67%).
  const percentage = (amount: bigint) =>
    sum > BigInt(0)
      ? Number((amount * BigInt(20000) + sum) / (sum * BigInt(2))) / 100
      : 0;
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
  });
  const money = (amount: bigint) => <Money lovelace={amount} />;
  let content: ReactNode;
  if (!valid)
    content = (
      <p className="type-body-small text-text-secondary">
        {t('treasuryUnavailable')}
      </p>
    );
  else if (count === 0) content = <p>{t('treasuryEmpty')}</p>;
  else
    content = (
      <>
        {sum > BigInt(0) && (
          <div
            aria-hidden="true"
            className="mb-space-4 relative mx-auto size-40"
          >
            <svg
              viewBox="0 0 100 100"
              className="size-full -rotate-90"
              focusable="false"
            >
              {amounts.map((amount, index) => {
                const share = percentage(amount),
                  start = amounts
                    .slice(0, index)
                    .reduce((total, value) => total + percentage(value), 0);
                return (
                  <circle
                    key={parts[index]}
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    strokeWidth="10"
                    pathLength="100"
                    strokeDasharray={`${share} ${100 - share}`}
                    strokeDashoffset={-start}
                    className={strokes[index]}
                  />
                );
              })}
            </svg>
            <span className="type-caption absolute inset-6 flex items-center justify-center text-center">
              <Money lovelace={sum} context="headline" tooltip={false} />
            </span>
          </div>
        )}
        <dl className="gap-space-4 flex flex-col">
          <div>
            <dt className="type-label">{t('totalPassed')}</dt>
            <dd>
              {money(sum)} · {t('withdrawals', { count })}
            </dd>
          </div>
          {parts.map((key, index) => (
            <div key={key}>
              <dt className="type-label">{t(key)}</dt>
              <dd>
                {money(amounts[index])}
                <span className="type-caption text-text-secondary block">
                  {t('withdrawals', { count: totals[key].count })} ·{' '}
                  {percent.format(percentage(amounts[index]) / 100)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </>
    );
  return (
    <section
      ref={card}
      className="bg-surface-raised border-border-subtle tablet:p-space-5 p-space-5 rounded-large min-w-0 border wrap-anywhere"
    >
      <div className="mb-space-4 gap-space-3 flex items-start justify-between">
        <h3 className="type-title-md">{t('treasury')}</h3>
        <InfoBubble
          cardRef={card}
          label={t('definitionLabel', { figure: t('treasury') })}
          title={t('treasuryExplanationTitle')}
        >
          {t('treasuryDefinition')}
        </InfoBubble>
      </div>
      {content}
    </section>
  );
}
