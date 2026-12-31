import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { raisedPanel } from '@/components/ui/classes';
import { analyticsTrail } from '@/lib/pageTrails';
import { EarlyTreasuryPayments } from './EarlyTreasuryPayments';

/** What left the treasury and the reserves before DReps could vote (#922). */
export function EarlyTreasuryPage() {
  const t = useTranslations('earlyTreasury');
  const shell = useTranslations('shell');
  return (
    <div className="py-space-6 text-text-primary space-y-space-8 wrap-anywhere">
      <div className="space-y-space-5">
        <Breadcrumbs
          items={analyticsTrail(shell('home'), shell('analytics'), t('title'))}
        />
        <header className="space-y-space-3 max-w-[960px]">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
        </header>
      </div>
      <section
        aria-labelledby="early-treasury-approval"
        className={`${raisedPanel} space-y-space-3`}
      >
        <h2 id="early-treasury-approval" className="type-title-md">
          {t('approval.title')}
        </h2>
        <p>{t('approval.signed')}</p>
        <p>{t('approval.ended')}</p>
      </section>
      <EarlyTreasuryPayments />
    </div>
  );
}
