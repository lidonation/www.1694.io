import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { earlyTreasuryPath } from '@/lib/analyticsAddress';

export const TREASURY_APPROVAL_ID = 'how-treasury-payments-are-approved';

export function TreasuryApproval() {
  const t = useTranslations('learn.treasury');
  const page = useTranslations('earlyTreasury');
  return (
    <section
      aria-labelledby={TREASURY_APPROVAL_ID}
      className="mt-space-7 gap-space-5 flex min-w-0 flex-col"
    >
      <h2
        id={TREASURY_APPROVAL_ID}
        className="cip-anchor type-title-md text-text-primary"
      >
        {t('title')}
      </h2>
      <div className="gap-space-2 flex flex-col">
        <h3 className="type-title-sm text-text-primary">{t('beforeTitle')}</h3>
        <p className="type-body">{t('before')}</p>
        <span className="inline-flex min-h-11 items-center">
          <Link href={earlyTreasuryPath}>{page('title')}</Link>
        </span>
      </div>
      <div className="gap-space-2 flex flex-col">
        <h3 className="type-title-sm text-text-primary">{t('afterTitle')}</h3>
        <p className="type-body">{t('after')}</p>
      </div>
    </section>
  );
}
