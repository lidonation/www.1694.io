import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { VoterFrame } from '@/components/voters/VoterFrame';
import {
  normalizeStakeAddress,
  voterQueryKey,
} from '@/components/voters/voterPresentation';
import { publicCanonical, publicOgMetadata } from '@/lib/publicMetadata';
import { getPublicVoter } from '@/services/requests/getPublicVoter';
import { getOgImageHash } from '@/services/requests/ogImages';
import Loading from './loading';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; voterId: string }>;
}): Promise<Metadata> {
  const { locale, voterId } = await params;
  // The voter's rendered card (#799) is keyed by its bech32 stake address,
  // whatever form the address used; read beside the translations.
  const address = normalizeStakeAddress(voterId);
  const [t, hash] = await Promise.all([
    getTranslations({ locale, namespace: 'voter' }),
    address && isLocale(locale)
      ? getOgImageHash('voter', address, locale)
      : null,
  ]);
  const title = t('voter');
  const metadata: Metadata = { title, robots: { index: false, follow: true } };
  if (!address || !isLocale(locale)) return metadata;
  // Shared links show the voter's card once one is stored; else the branded one.
  return {
    ...metadata,
    ...publicOgMetadata({
      locale,
      title,
      url: publicCanonical(locale, `/voters/${address}`),
      type: 'profile',
      image: { type: 'voter', id: address, hash, alt: address },
    }),
  };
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
