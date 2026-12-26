import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { cipReaderData } from '@/lib/webpageStructuredData';
import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { workstreams, carriers } from '@/lib/workstreams/content';
import { loadPublishedWorkstreams } from '@/lib/workstreams/published.server';
import type { Metadata } from 'next';
import { editorialMetadata } from '@/lib/editorialMetadata';
import CipReader from '@/components/1694.io/CipReader';
import { ConversationHistory } from '@/components/learn/ConversationHistory';
import { ConversationHistoryLoading } from '@/components/learn/ConversationHistoryFrame';
import { loadHistoryPage } from '@/lib/cip1694/history.server';
import type { HistoryPage } from '@/lib/cip1694/history';
import { loadCip } from '@/lib/cip1694/source';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return editorialMetadata(locale, 'cip1694');
}

async function Archive({ history }: { history: Promise<HistoryPage | null> }) {
  return <ConversationHistory initial={await history} />;
}

async function PublishedWorkstreams() {
  return (
    <OngoingWorkstreams
      content={await loadPublishedWorkstreams()}
      carriers={carriers}
    />
  );
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Start the archive request now so it runs alongside the document load;
  // only the Suspense boundary below waits for it.
  const history = loadHistoryPage().catch((error: unknown) => {
    console.warn('CIP-1694 conversation archive unavailable', error);
    return null;
  });
  const [state, t] = await Promise.all([
    loadCip(),
    getTranslations({ locale, namespace: 'cipReader' }),
  ]);
  return (
    <>
      <WebpageJsonLd
        data={cipReaderData(
          locale,
          { home: t('home'), learn: t('learn') },
          state,
        )}
      />
      <CipReader
        state={state}
        workstreams={
          <Suspense
            fallback={
              <OngoingWorkstreams content={workstreams} carriers={carriers} />
            }
          >
            <PublishedWorkstreams />
          </Suspense>
        }
        history={
          <Suspense fallback={<ConversationHistoryLoading />}>
            <Archive history={history} />
          </Suspense>
        }
      />
    </>
  );
}
