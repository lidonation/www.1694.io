import { publicOrigin } from '@/lib/publicMetadata';
import { proposalPath } from '@/lib/proposalDetail';
import { ProposalDetailClient } from '@/components/proposals/ProposalDetailClient';
import english from '../../../../messages/proposal-detail.en.json';
export const metadata = {
  title: english.proposal,
  robots: { index: false, follow: true },
};
export default async function ProposalStatus({
  searchParams,
  params,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ id?: string; status?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  return (
    <ProposalDetailClient
      id={query.id ?? ''}
      canonicalUrl={`${publicOrigin()}/${locale}${proposalPath(query.id ?? '')}`}

      seed={{ status: query.status === '503' ? 'failed' : 'not-found' }}
    />
  );
}
