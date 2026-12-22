import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Container } from '@/components/layout/Container';
import { SitemapDirectory } from '@/components/sitemap/SitemapDirectory';
import { isLocale } from '@/constants/locales';
import { publicRouteMetadata } from '@/lib/publicMetadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'sitemapPage' });
  return {
    title: t('title'),
    description: t('lead'),
    // The translations are unreviewed, so only English is indexed, as in sitemap.xml.
    ...publicRouteMetadata(locale, '/sitemap', {
      query: '',
      indexable: locale === 'en',
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'sitemapPage' });
  return (
    <Container>
      <div className="py-10">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body-large text-text-secondary mt-space-3 mb-space-8">
          {t('lead')}
        </p>
        <SitemapDirectory />
      </div>
    </Container>
  );
}
