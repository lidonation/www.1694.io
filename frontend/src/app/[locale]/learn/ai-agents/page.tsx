import { OfflineCopy } from '@/components/offline/OfflineCopy';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AgentsPage } from '@/components/agents/AgentsPage';
import { Container } from '@/components/layout/Container';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { isLocale, type Locale } from '@/constants/locales';
import { urls } from '@/constants/urls';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';
import { agentsPageData } from '@/lib/webpageStructuredData';

// The address and the switch belong to the deployment, not to the build.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// The translations are unreviewed, so only English is indexed, as in sitemap.xml.
const isIndexed = (locale: Locale) => locale === 'en';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'agentsPage' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, '/learn/ai-agents', {
      query: '',
      indexable: isIndexed(locale),
    }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'agentsPage' });
  return (
    <Container>
      <WebpageJsonLd
        data={agentsPageData(locale, isIndexed(locale), {
          home: t('home'),
          learn: t('learn'),
          title: t('title'),
          lead: t('lead'),
        })}
      />
      <OfflineCopy />
      <AgentsPage
        address={`${urls.baseServerUrl.replace(/\/$/, '')}/mcp`}
        enabled={await isRuntimeSettingEnabled('mcp-server')}
      />
    </Container>
  );
}
