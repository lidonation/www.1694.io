import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { VotingCenter } from '@/components/votingCenter/VotingCenter';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('governanceSignIn');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <VotingCenter />;
}
