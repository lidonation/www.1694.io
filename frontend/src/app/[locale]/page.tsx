import { getRouteMessages } from '@/components/providers/RouteMessages';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import { pulseNamespaces } from '@/i18n/clientMessages';
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query';
import { getPublicHomeMetrics } from '@/services/requests/getPublicHomeMetrics';
import { metricsQueryKeyFor } from '../../../types/metrics';
import { getPublicHomeActivity } from '@/services/requests/getPublicHomeActivity';
import { homeActivityQueryKey } from '../../../types/activity';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import { HomeOpening } from '@/components/home/HomeOpening';
import { SurveySpotlight } from '@/components/home/SurveySpotlight';
import { HomePanels } from '@/components/home/HomePanels';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { websiteData } from '@/lib/webpageStructuredData';
import { locales } from '@/constants/locales';
import { editorialMetadata } from '@/lib/editorialMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return editorialMetadata(locale, 'home');
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Release images receive the public API URL at startup, after the build.
  await connection();
  const client = new QueryClient();
  const [metrics, page] = await Promise.all([
    getPublicHomeMetrics(),
    getPublicHomeActivity(),
  ]);
  if (metrics) client.setQueryData(metricsQueryKeyFor('home'), metrics);
  if (page) client.setQueryData(homeActivityQueryKey, page);
  const messages = await getRouteMessages(locale, [
    ...pulseNamespaces,
    'surveyList',
    'surveySpotlight',
  ]);
  return (
    <ScopedMessagesProvider messages={messages}>
      <div className="py-space-8" data-content-reveal>
        {locale === locales.defaultLocale && (
          <WebpageJsonLd data={websiteData()} />
        )}
        <LegacyCipRedirect />
        <HydrationBoundary state={dehydrate(client)}>
          <HomeOpening initialUnavailable={!metrics} />
          <SurveySpotlight />
          <HomePanels initialUnavailable={!page} />
        </HydrationBoundary>
      </div>
    </ScopedMessagesProvider>
  );
}
