import { getTranslations } from 'next-intl/server';
import { Suspense, type ReactNode } from 'react';
import type { Locale } from '@/constants/locales';
import { loadProposalDetail } from '@/services/requests/getProposalDetail';
import {
  canonicalProposalId,
  normalizeProposalRouteId,
} from '@/lib/proposalDetail';
import {
  proposalDetailGraph,
  proposalDetailMetadata,
  withdrawalMetadata,
} from '@/lib/proposalMetadata';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { getOgImageHash } from '@/services/requests/ogImages';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id: routeId } = await params;
  const id = normalizeProposalRouteId(routeId);
  // The image hash is read beside the record, so neither waits on the other.
  const [t, detail, hash] = await Promise.all([
    getTranslations({ locale, namespace: 'proposalDetail' }),
    loadProposalDetail(id),
    getOgImageHash('budget-proposal', canonicalProposalId(id), locale),
  ]);
  return proposalDetailMetadata(
    locale,
    id,
    detail,
    t('proposal'),
    hash,
    await withdrawalMetadata(locale, detail),
  );
}

async function DetailJsonLd({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id: routeId } = await params;
  const id = normalizeProposalRouteId(routeId);
  const detail = await loadProposalDetail(id);
  return <WebpageJsonLd data={await proposalDetailGraph(locale, id, detail)} />;
}

export default function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: Locale; id: string }>;
}) {
  return (
    <>
      {/* Read behind its own boundary, so the loading page still shows first. */}
      <Suspense fallback={null}>
        <DetailJsonLd params={params} />
      </Suspense>
      {children}
    </>
  );
}
