import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Container } from '@/components/layout/Container';
import { RoadmapPage } from '@/components/roadmap/RoadmapPage';
import { isLocale } from '@/constants/locales';
import { publicRouteMetadata } from '@/lib/publicMetadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'roadmapPage' });
  return {
    title: t('title'),
    description: t('lead'),
    // The translations are unreviewed, so only English is indexed, as in sitemap.xml.
    ...publicRouteMetadata(locale, '/roadmap', {
      query: '',
      indexable: locale === 'en',
    }),
  };
}

export default function Page() {
  return (
    <Container>
      <RoadmapPage />
    </Container>
  );
}
