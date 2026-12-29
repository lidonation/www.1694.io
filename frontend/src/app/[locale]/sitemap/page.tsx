import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Container } from '@/components/layout/Container';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { sitemapPages } from '@/components/sitemap/links';
import { SitemapDirectory } from '@/components/sitemap/SitemapDirectory';
import { isLocale, type Locale } from '@/constants/locales';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { listGraph } from '@/lib/webpageStructuredData';

type Props = { params: Promise<{ locale: string }> };

// The translations are unreviewed, so only English is indexed, as in sitemap.xml.
const isIndexed = (locale: Locale) => locale === 'en';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'sitemapPage' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, '/sitemap', {
      query: '',
      indexable: isIndexed(locale),
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'sitemapPage' });
  return (
    <Container>
      <WebpageJsonLd
        data={listGraph({
          locale,
          path: '/sitemap',
          indexable: isIndexed(locale),
          name: t('title'),
          inLanguage: locale,
          items: sitemapPages().map(({ key, href }) => ({
            name: t(`links.${key}`),
            path: href,
          })),
        })}
      />
      <div className="py-space-7">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body-large text-text-secondary mt-space-3 mb-space-8">
          {t('lead')}
        </p>
        <SitemapDirectory />
      </div>
    </Container>
  );
}
