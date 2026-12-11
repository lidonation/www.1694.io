import type { Metadata } from 'next';
import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { VotingBodiesAnalytics } from '@/components/analytics/VotingBodiesAnalytics';
import { siteName } from '@/lib/brandMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return {
    title: {
      absolute: `${t('analytics.tabs.voting-bodies')} · ${t('shell.analytics')} · ${siteName}`,
    },
    robots: { index: false, follow: true },
  };
}

export default async function Page() {
  // The frame reads the period and view from the query string, so render per
  // request instead of prerendering a page without them.
  await connection();
  return <VotingBodiesAnalytics />;
}
