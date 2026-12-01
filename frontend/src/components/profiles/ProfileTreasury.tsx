'use client';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { AdaAmount, useAdaFormatter } from '@/components/formatting/Values';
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
  const formatAda = useAdaFormatter();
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
  const money = (amount: bigint) => (
    <AdaAmount value={lovelaceAdaValue(amount)} />
  );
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
          <div aria-hidden="true" className="relative mx-auto mb-4 size-40">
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
              {formatAda(lovelaceAdaValue(sum), 'headline')}
            </span>
          </div>
        )}
        <dl className="flex flex-col gap-4">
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
      className="bg-surface-raised border-border-subtle tablet:p-6 min-w-0 rounded-xl border p-5 wrap-anywhere"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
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
