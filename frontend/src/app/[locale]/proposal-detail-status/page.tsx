import { ProposalDetailClient } from '@/components/proposals/ProposalDetailClient';
import english from '../../../../messages/proposal-detail.en.json';
export const metadata = {
  title: english.proposal,
  robots: { index: false, follow: true },
};
export default async function ProposalStatus({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; status?: string }>;
}) {
  const params = await searchParams;
  return (
    <ProposalDetailClient
      id={params.id ?? ''}
      seed={{ status: params.status === '503' ? 'failed' : 'not-found' }}
    />
  );
}
