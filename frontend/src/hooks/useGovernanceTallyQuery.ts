'use client';

import { useQuery } from '@tanstack/react-query';
import { getProposalTally } from '@/services/requests/getProposalTally';

export function useGovernanceTallyQuery(id: string | null | undefined) {
  return useQuery({
    queryKey: ['governanceTally', id],
    queryFn: () => getProposalTally(id!),
    enabled: !!id,
    refetchOnWindowFocus: false,
  });
}
