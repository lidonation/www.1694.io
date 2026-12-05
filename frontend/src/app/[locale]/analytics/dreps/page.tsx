import type { Metadata } from 'next';
import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { DRepAnalytics } from '@/components/analytics/DRepAnalytics';
import { NetworkDRepVotingPowerHistory } from '@/components/analytics/NetworkDRepVotingPowerHistory';
import { TreasuryDRepTurnout } from '@/components/analytics/TreasuryDRepTurnout';
import { CONFIGURED_NETWORK } from '@/constants/urls';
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
      absolute: `${t('analytics.tabs.dreps')} · ${t('shell.analytics')} · ${siteName}`,
    },
    robots: { index: false, follow: true },
  };
}

export default async function Page() {
  // The frame reads the period and view from the query string, so render per
  // request instead of prerendering a page without them.
  await connection();
  return (
    <>
      <DRepAnalytics />
      {CONFIGURED_NETWORK === 'preview' &&
      process.env.DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED === 'true' ? (
        <NetworkDRepVotingPowerHistory />
      ) : null}
      {process.env.TREASURY_DREP_TURNOUT_ENABLED === 'true' ? (
        <TreasuryDRepTurnout />
      ) : null}
    </>
  );
}
