import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import {
  proposalListMetadata,
  proposalListVariant,
} from '@/lib/proposalMetadata';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { listGraph } from '@/lib/webpageStructuredData';
import { listedProposals } from '@/lib/cycleProposalList';
import { proposalPath } from '@/lib/proposalDetail';
import { proposalListTrail } from '@/lib/pageTrails';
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
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = proposalQuery(await searchParams);
  const seed = await getProposalFrame(query);
  const figures = seed.result?.cycle
    ? await getCycleFiguresSeed(seed.result.group, seed.result.cycle)
    : undefined;
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'proposalFrame' });
  return (
    <>
      {seed.result && (
        <WebpageJsonLd
          data={listGraph({
            locale,
            path: '/cardano-governance-proposals',
            ...proposalListVariant(
              Object.fromEntries(new URLSearchParams(query)),
              seed.result,
            ),
            name: t('title'),
            inLanguage: locale,
            items: listedProposals(seed.result).map(({ id, title }) => ({
              name: title,
              path: proposalPath(id),
            })),
            trail: proposalListTrail(t),
          })}
        />
      )}
      <ProposalsPage seed={seed} figuresSeed={figures} />
    </>
  );
}
