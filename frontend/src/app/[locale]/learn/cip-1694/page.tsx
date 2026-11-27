import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { workstreams, carriers } from '@/lib/workstreams/content';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import CipReader from '@/components/1694.io/CipReader';
import { ConversationHistory } from '@/components/learn/ConversationHistory';
import { loadHistoryPage } from '@/lib/cip1694/history.server';
import { loadCip } from '@/lib/cip1694/source';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learn' });
  return { title: t('cip1694') };
}

export default async function Page() {
  const [state, history] = await Promise.all([
    loadCip(),
    loadHistoryPage().catch((error: unknown) => {
      console.warn('CIP-1694 conversation archive unavailable', error);
      return null;
    }),
  ]);
  return (
    <CipReader
      state={state}
      workstreams={
        <OngoingWorkstreams content={workstreams} carriers={carriers} />
      }
      history={<ConversationHistory initial={history} />}
    />
  );
}
