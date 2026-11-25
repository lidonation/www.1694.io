import type { Metadata } from 'next';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { getTranslations } from 'next-intl/server';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import { Button } from '@/components/ui/Button';
import { siteTitle } from '@/lib/brandMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'shell' });
  // A layout template does not apply to a page in the same route segment.
  return { title: { absolute: siteTitle(t('home')) } };
}

export default async function Page() {
  const t = await getTranslations();
  return (
    <div className="py-space-8">
      <LegacyCipRedirect />
      <h1 className="type-title-xl text-text-primary">{t('home.title')}</h1>
      <p className="type-body text-text-secondary mt-space-4 mb-space-5">
        {t('home.comingLater')}
      </p>
      <Button href={routes.cip1694}>{t('home.readCip')}</Button>
    </div>
  );
}
