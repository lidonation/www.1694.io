import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { VotingCenterEntry } from '@/components/votingCenter/VotingCenterEntry';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('votingCenter');
  return { title: t('read.edit'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <VotingCenterEntry casting />;
}
