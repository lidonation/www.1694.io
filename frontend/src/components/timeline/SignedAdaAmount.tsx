'use client';
import { useTranslations } from 'next-intl';
import { AdaAmount } from '@/components/formatting/Values';
import { lovelaceAdaValue } from '@/lib/valueFormatters';

/**
 * An exact signed ADA change: a typographic minus or a plus, then the amount.
 * `negative` marks a change that lowers voting power even when the recorded
 * amount is positive (a delegator leaving with their stake).
 */
export function SignedAdaAmount({
  lovelace,
  negative = false,
}: {
  lovelace?: string | null;
  negative?: boolean;
}) {
  const t = useTranslations('timeline');
  const ada = lovelaceAdaValue(lovelace);
  if (ada === null) return <>{t('notAvailable')}</>;
  return (
    <span>
      {negative || ada.startsWith('-') ? '−' : '+'}
      <AdaAmount value={ada.replace(/^-/, '')} />
    </span>
  );
}
