import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import { proposalListMetadata } from '@/lib/proposalMetadata';
import ProposalsPage from './content';
import { getCycleFiguresSeed } from '@/services/requests/getCycleFiguresSeed';
import { getProposalFrame } from '@/services/requests/getProposalFrame';
import { proposalQuery } from '@/lib/proposalScope';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = (await params).locale;
  const t = await getTranslations({ locale, namespace: 'proposalFrame' });
  const query = proposalQuery(await searchParams);
  const seed = await getProposalFrame(query);
  const metadata = proposalListMetadata(
    locale,
    Object.fromEntries(new URLSearchParams(query)),
    seed.result,
    t('title'),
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
  const seed = await getProposalFrame(query);
  const figures = seed.result?.cycle
    ? await getCycleFiguresSeed(seed.result.group, seed.result.cycle)
    : undefined;
  return <ProposalsPage seed={seed} figuresSeed={figures} />;
}
