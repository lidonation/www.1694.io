import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EarlyTreasuryPage } from '@/components/analytics/EarlyTreasuryPage';
import { Container } from '@/components/layout/Container';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { isLocale, type Locale } from '@/constants/locales';
import { earlyTreasuryPath } from '@/lib/analyticsAddress';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { earlyTreasuryData } from '@/lib/webpageStructuredData';

type Props = { params: Promise<{ locale: string }> };

// The translations are unreviewed, so only English is indexed, as in sitemap.xml.
const isIndexed = (locale: Locale) => locale === 'en';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'earlyTreasury' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, earlyTreasuryPath, {
      query: '',
      indexable: isIndexed(locale),
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale });
  return (
    <Container>
      <WebpageJsonLd
        data={earlyTreasuryData(locale, isIndexed(locale), {
          home: t('shell.home'),
          analytics: t('shell.analytics'),
          title: t('earlyTreasury.title'),
          lead: t('earlyTreasury.lead'),
        })}
      />
      <EarlyTreasuryPage />
    </Container>
  );
}
