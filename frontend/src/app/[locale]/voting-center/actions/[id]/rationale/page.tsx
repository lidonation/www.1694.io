import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { VotingCenterAction } from '@/components/votingCenter/VotingCenter';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('votingCenter.rationale');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  if (canonicalGovernanceActionId(id) !== id) notFound();
  return <VotingCenterAction id={id} rationale />;
}
