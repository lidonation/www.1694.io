'use client';
import { ProposalPage } from '@/components/proposals/ProposalPage';
export default function ProposalNotFound() {
  return (
    <ProposalPage id="" result={{ status: 'not-found' }} onRetry={() => {}} />
  );
}
