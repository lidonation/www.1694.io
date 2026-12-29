'use client';

import { Money, type MoneyProps } from '@/components/formatting/Money';
import type { AwardedTotals } from '@/lib/entityProfile';
import { useEntityTranslations } from './useEntityTranslations';

/** One line per currency, over every program. Nothing is converted. */
export function AwardedAmounts({
  totals,
  variant,
  className,
}: {
  totals: AwardedTotals['totals'];
  variant?: MoneyProps['variant'];
  className?: string;
}) {
  return (
    <ul data-awarded-totals className={className}>
      {totals.map(({ ticker, amount }) => (
        <li key={ticker}>
          <Money
            value={amount}
            currency={ticker}
            variant={variant}
            tooltip={false}
          />
        </li>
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
