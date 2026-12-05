import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { StatePanel } from '@/components/ui/StatePanel';
import { SiteNotFound } from '../not-found';

export const metadata: Metadata = { robots: { index: false, follow: true } };
export default async function MboRouteStatus({
  searchParams,
}: {
  searchParams: Promise<{ path?: string; status?: string }>;
}) {
  const query = await searchParams;
  if (query.status === '503') {
    const t = await getTranslations('mboRoutes');
    return (
      <StatePanel headingLevel={1} variant="page" title={t('failed')}>
        <p>{t('failedBody')}</p>
      </StatePanel>
    );
  }
  return <SiteNotFound pathname={query.path ?? ''} />;
}
