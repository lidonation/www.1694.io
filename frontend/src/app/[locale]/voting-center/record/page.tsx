import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DelegatorRecord } from '@/components/votingCenter/DelegatorRecord';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('votingCenter.record');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <DelegatorRecord />;
}
