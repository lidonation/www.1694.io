import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { TreasuryAnalytics } from '@/components/analytics/TreasuryAnalytics';
import { isLocale } from '@/constants/locales';
import { siteName } from '@/lib/brandMetadata';
import { publicOgMetadata, publicOrigin } from '@/lib/publicMetadata';
import { getOgImageHash } from '@/services/requests/ogImages';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale });
  const title = `${t('analytics.tabs.treasury')} · ${t('shell.analytics')} · ${siteName}`;
  // The daily-rendered analytics card (#801); branded card until one is stored.
  const hash = await getOgImageHash('section', 'analytics', locale);
  return {
    title: { absolute: title },
    robots: { index: false, follow: true },
    ...publicOgMetadata({
      locale,
      title,
      url: `${publicOrigin()}/${locale}/analytics`,
      image: { type: 'section', id: 'analytics', hash, alt: title },
    }),
  };
}

export default async function Page() {
  // The frame reads the period and view from the query string, so render per
  // request instead of prerendering a page without them.
  await connection();
  return <TreasuryAnalytics />;
}
