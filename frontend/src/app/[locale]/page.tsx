import { getRouteMessages } from '@/components/providers/RouteMessages';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import { pulseNamespaces } from '@/i18n/clientMessages';
import { Suspense } from 'react';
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
import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import {
  GovernanceOutlook,
  GovernanceOutlookPlaceholder,
  HomeOpening,
} from '@/components/home/HomeOpening';
import { HomeActivityEntry } from '@/components/home/HomeActivityEntry';
import { HomeActivityPlaceholder } from '@/components/home/HomeActivityPlaceholder';
import { SurveySpotlight } from '@/components/home/SurveySpotlight';
import { HomePanels } from '@/components/home/HomePanels';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { homeData } from '@/lib/webpageStructuredData';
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

async function OutlookSnapshot({
  seed,
}: {
  seed: ReturnType<typeof getPublicHomeMetrics>;
}) {
  const metrics = await seed;
  const client = new QueryClient();
  if (metrics) client.setQueryData(metricsQueryKeyFor('home'), metrics);
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <GovernanceOutlook initialUnavailable={!metrics} />
    </HydrationBoundary>
  );
}

async function ActivitySnapshot({
  seed,
}: {
  seed: ReturnType<typeof getPublicHomeActivity>;
}) {
  const activity = await seed;
  const client = new QueryClient();
  if (activity) client.setQueryData(homeActivityQueryKey, activity);
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <HomeActivityEntry initialUnavailable={!activity} />
    </HydrationBoundary>
  );
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Release images receive the public API URL at startup, after the build.
  await connection();
  const metrics = getPublicHomeMetrics();
  const activity = getPublicHomeActivity();
  const t = await getTranslations({ locale, namespace: 'homeOpening' });
  const messages = await getRouteMessages(locale, [
    ...pulseNamespaces,
    'governanceReference',
    'homeOpenActions',
    'surveyList',
    'surveySpotlight',
  ]);
  return (
    <ScopedMessagesProvider messages={messages}>
      <div className="py-space-8" data-content-reveal>
        {locale === locales.defaultLocale && (
          <WebpageJsonLd data={homeData(locale, t('title'))} />
        )}
        <LegacyCipRedirect />
        <HomeOpening
          outlook={
            <Suspense fallback={<GovernanceOutlookPlaceholder />}>
              <OutlookSnapshot seed={metrics} />
            </Suspense>
          }
        />
        <SurveySpotlight />
        <HomePanels
          activity={
            <Suspense fallback={<HomeActivityPlaceholder />}>
              <ActivitySnapshot seed={activity} />
            </Suspense>
          }
        />
      </div>
    </ScopedMessagesProvider>
  );
}
