import { publicOrigin } from '@/lib/publicMetadata';
import { normalizeProposalRouteId, proposalPath } from '@/lib/proposalDetail';
import { notFound } from 'next/navigation';
import { loadProposalDetail } from '@/services/requests/getProposalDetail';
import { ProposalDetailClient } from '@/components/proposals/ProposalDetailClient';

export default async function ProposalDetailPage({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}) {
  const { id: routeId, locale } = await params;
  const id = normalizeProposalRouteId(routeId);
  const seed = await loadProposalDetail(id);
  if (seed.status === 'not-found') notFound();
  return (
    <ProposalDetailClient
      id={id}
      seed={seed}
      canonicalUrl={`${publicOrigin()}/${locale}${proposalPath(id)}`}
    />
  );
}
