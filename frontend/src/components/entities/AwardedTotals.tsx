'use client';

import { useLocale } from 'next-intl';
import { AssetAmount } from '@/components/budget/TreasuryTracking';
import { useAdaFormatter } from '@/components/formatting/Values';
import type { AwardedTotals } from '@/lib/entityProfile';
import { useEntityTranslations } from './useEntityTranslations';

/** One line per currency, over every program. Nothing is converted. */
export function AwardedAmounts({
  totals,
  className,
}: {
  totals: AwardedTotals['totals'];
  className?: string;
}) {
  const ada = useAdaFormatter();
  const locale = useLocale();
  const amountOf = ({ ticker, amount }: AwardedTotals['totals'][number]) => {
    if (ticker === 'ADA') return ada(amount, 'list');
    if (ticker === 'USD')
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'USD',
        trailingZeroDisplay: 'stripIfInteger',
      }).format(amount as `${number}`);
    return <AssetAmount asset={ticker} amount={amount} />;
  };
  return (
    <ul data-awarded-totals className={className}>
      {totals.map((total) => (
        <li key={total.ticker}>{amountOf(total)}</li>
      ))}
    </ul>
  );
}

/** What the totals leave out, so a partial sum is never read as the whole. */
export function AwardsMissing({
  missing,
}: {
  missing?: AwardedTotals['missing'];
}) {
  const t = useEntityTranslations();
  return missing?.map((gap) => (
    <p
      key={gap}
      data-awards-missing={gap}
      className="type-caption text-text-secondary"
    >
      {t(`awards.missing.${gap}`)}
    </p>
  ));
}
