'use client';

import { useQuery } from '@tanstack/react-query';
import { getProposalTally } from '@/services/requests/getProposalTally';

export function useGovernanceTallyQuery(
  id: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ['governanceTally', id],
    queryFn: () => getProposalTally(id!),
    enabled: !!id && options.enabled !== false,
    retry: options.enabled === false ? false : undefined,
    refetchOnWindowFocus: false,
  });
}
