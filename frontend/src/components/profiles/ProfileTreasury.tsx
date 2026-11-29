'use client';
import { useRef } from 'react';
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
  const percentage = (amount: bigint) =>
    Number(sum > BigInt(0) ? (amount * BigInt(10000)) / sum : BigInt(0)) / 100;
  const money = (amount: bigint) => {
    const fraction = (amount % BigInt(1000000))
      .toString()
      .padStart(6, '0')
      .replace(/0+$/, '');
    const format = new Intl.NumberFormat(locale);
    const decimal =
      format.formatToParts(1.1).find((part) => part.type === 'decimal')
        ?.value || '.';
    return `₳ ${format.format(amount / BigInt(1000000))}${fraction ? decimal + fraction : ''}`;
  };
  return (
    <section
      ref={card}
      className="bg-surface-raised border-border-subtle min-w-0 rounded-xl border p-5 wrap-anywhere"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="type-title-sm">{t('treasury')}</h2>
        <InfoBubble
          cardRef={card}
          label={t('definitionLabel', { figure: t('treasury') })}
          title={t('treasuryExplanationTitle')}
        >
          {t('treasuryDefinition')}
        </InfoBubble>
      </div>
      {!valid ? (
        <p className="type-body-small text-text-secondary">
          {t('treasuryUnavailable')}
        </p>
      ) : count === 0 ? (
        <p>{t('treasuryEmpty')}</p>
      ) : (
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
                {money(sum)}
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
                    {new Intl.NumberFormat(locale, {
                      style: 'percent',
                      maximumFractionDigits: 2,
                    }).format(percentage(amounts[index]) / 100)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
