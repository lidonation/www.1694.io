import { Suspense } from 'react';
import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { workstreams, carriers } from '@/lib/workstreams/content';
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

export default async function Page() {
  // Start the archive request now so it runs alongside the document load;
  // only the Suspense boundary below waits for it.
  const history = loadHistoryPage().catch((error: unknown) => {
    console.warn('CIP-1694 conversation archive unavailable', error);
    return null;
  });
  const state = await loadCip();
  return (
    <CipReader
      state={state}
      workstreams={
        <OngoingWorkstreams content={workstreams} carriers={carriers} />
      }
      history={
        <Suspense fallback={<ConversationHistoryLoading />}>
          <Archive history={history} />
        </Suspense>
      }
    />
  );
}
