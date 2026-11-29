import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { VoterFrame } from '@/components/voters/VoterFrame';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; voterId: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'voter' });
  return { title: t('voter'), robots: { index: false, follow: true } };
}

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ voterId: string }>;
}) {
  const { voterId } = await params;
  return (
    <VoterFrame key={voterId} voterId={voterId}>
      {children}
    </VoterFrame>
  );
}
