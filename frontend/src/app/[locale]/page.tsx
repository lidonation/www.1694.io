import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import { HomeOpening } from '@/components/home/HomeOpening';
import { HomePanels } from '@/components/home/HomePanels';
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
  return (
    <div className="py-space-8">
      <LegacyCipRedirect />
      <HomeOpening />
      <HomePanels />
    </div>
  );
}
