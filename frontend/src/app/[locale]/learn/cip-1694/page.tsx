import { OfflineCopy } from '@/components/offline/OfflineCopy';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale, type Locale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { cipReaderData } from '@/lib/webpageStructuredData';
import { TreasuryApproval } from '@/components/learn/TreasuryApproval';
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
import type { CipReaderState } from '@/lib/cip1694/types';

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

async function ReaderJsonLd({
  locale,
  labels,
  state,
  history,
}: {
  locale: Locale;
  labels: { home: string; learn: string };
  state: CipReaderState;
  history: Promise<HistoryPage | null>;
}) {
  return (
    <WebpageJsonLd data={cipReaderData(locale, labels, state, await history)} />
  );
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
  // only the Suspense boundaries below wait for it.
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
      {/* It describes the comments, so it waits for them, but the page does not. */}
      <Suspense fallback={null}>
        <ReaderJsonLd
          locale={locale}
          labels={{ home: t('home'), learn: t('learn') }}
          state={state}
          history={history}
        />
      </Suspense>
      {state.kind === 'ready' && <OfflineCopy />}
      <CipReader
        state={state}
        treasury={<TreasuryApproval />}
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
