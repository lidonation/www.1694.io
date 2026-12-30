import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ApiDocsPage } from '@/components/apiDocs/ApiDocsPage';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { isLocale, type Locale } from '@/constants/locales';
import { urls } from '@/constants/urls';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';
import { apiDocsPageData } from '@/lib/webpageStructuredData';

// The address and the switch belong to the deployment, not to the build.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// The translations are unreviewed, so only English is indexed, as in sitemap.xml.
const isIndexed = (locale: Locale) => locale === 'en';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'apiDocsPage' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, '/learn/api', {
      query: '',
      indexable: isIndexed(locale),
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'apiDocsPage' });
  return (
    <>
      <WebpageJsonLd
        data={apiDocsPageData(locale, isIndexed(locale), {
          home: t('home'),
          learn: t('learn'),
          title: t('title'),
          lead: t('lead'),
        })}
      />
      <ApiDocsPage
        base={urls.baseServerUrl.replace(/\/$/, '')}
        enabled={await isRuntimeSettingEnabled('public-api')}
      />
    </>
  );
}
