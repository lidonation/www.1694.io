import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Container } from '@/components/layout/Container';
import { RoadmapPage } from '@/components/roadmap/RoadmapPage';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { isLocale, type Locale } from '@/constants/locales';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { roadmapData } from '@/lib/webpageStructuredData';

type Props = { params: Promise<{ locale: string }> };

// The translations are unreviewed, so only English is indexed, as in sitemap.xml.
const isIndexed = (locale: Locale) => locale === 'en';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'roadmapPage' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, '/roadmap', {
      query: '',
      indexable: isIndexed(locale),
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'roadmapPage' });
  return (
    <Container>
      <WebpageJsonLd
        data={roadmapData(locale, isIndexed(locale), {
          title: t('title'),
          lead: t('lead'),
        })}
      />
      <RoadmapPage />
    </Container>
  );
}
