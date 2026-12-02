import { headerDestinations } from '@/components/layout/header.types';
import { Button } from '@/components/ui/Button';
import { getTranslations } from 'next-intl/server';

export async function GovernanceActionError({ status }: { status: 404 | 503 }) {
  const t = await getTranslations('governanceActionRoutes');
  return (
    <div className="pt-space-6 pb-space-9">
      <h1 className="type-title-xl text-text-primary mb-space-6">
        {t(status === 404 ? 'notFound' : 'unavailable')}
      </h1>
      <Button href={headerDestinations.onChain}>{t('backToList')}</Button>
    </div>
  );
}
