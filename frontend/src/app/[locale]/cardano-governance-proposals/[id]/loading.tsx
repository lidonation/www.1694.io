'use client';
import { ProposalPage } from '@/components/proposals/ProposalPage';
export default function ProposalLoading() {
  return (
    <ProposalPage
      id=""
      result={{ status: 'failed' }}
      loading
      onRetry={() => {}}
    />
  );
}
