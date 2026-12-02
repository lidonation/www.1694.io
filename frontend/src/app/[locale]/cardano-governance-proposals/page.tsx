import type { Locale } from '@/constants/locales';
import { proposalListMetadata } from '@/lib/proposalMetadata';
import ProposalsPage from './content';
import { getProposalFrame } from '@/services/requests/getProposalFrame';
import { proposalQuery } from '@/lib/proposalScope';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = proposalQuery(await searchParams);
  const seed = await getProposalFrame(query);
  const metadata = proposalListMetadata(
    (await params).locale,
    Object.fromEntries(new URLSearchParams(query)),
    seed.result,
  );
  return seed.result
    ? metadata
    : { ...metadata, robots: { index: false, follow: true } };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = proposalQuery(await searchParams);
  return <ProposalsPage seed={await getProposalFrame(query)} />;
}
