'use client';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { earlyTreasuryPath } from '@/lib/analyticsAddress';

/** Leads from the group of MIR withdrawals to the page that explains them (#927). */
export function EarlyTreasuryLink() {
  const t = useTranslations('cycleSummary');
  return (
    <p>
      <Link href={earlyTreasuryPath} arrow>
        {t('earlyTreasury')}
      </Link>
    </p>
  );
}
