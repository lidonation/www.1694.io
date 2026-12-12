import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { VoterFrame } from '@/components/voters/VoterFrame';
import {
  normalizeStakeAddress,
  voterQueryKey,
} from '@/components/voters/voterPresentation';
import { getPublicVoter } from '@/services/requests/getPublicVoter';
import Loading from './loading';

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
    <Suspense key={voterId} fallback={<Loading />}>
      <VoterDataBoundary voterId={voterId}>{children}</VoterDataBoundary>
    </Suspense>
  );
}

async function VoterDataBoundary({
  voterId,
  children,
}: {
  voterId: string;
  children: ReactNode;
}) {
  const frame = <VoterFrame voterId={voterId}>{children}</VoterFrame>;
  const address = normalizeStakeAddress(voterId);
  if (!address) return frame;

  // The release image receives the API URL at runtime, not at build time.
  await connection();
  const profile = await getPublicVoter(address);
  if (!profile) return frame;

  const client = new QueryClient();
  client.setQueryData(voterQueryKey(address), profile);
  return (
    <HydrationBoundary state={dehydrate(client)}>{frame}</HydrationBoundary>
  );
}
