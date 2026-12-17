import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AiConnectCallback } from '@/components/votingCenter/AiConnectCallback';
import { aiProviders, type AiProviderId } from '@/services/requests/aiAssist';

type Props = { params: Promise<{ provider: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('votingCenter.assist.callback');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { provider } = await params;
  if (!aiProviders.includes(provider as AiProviderId)) notFound();
  return <AiConnectCallback provider={provider as AiProviderId} />;
}
