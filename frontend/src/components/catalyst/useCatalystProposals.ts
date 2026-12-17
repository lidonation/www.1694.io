'use client';

import { useQuery } from '@tanstack/react-query';
import { getCatalystProposals } from '@/lib/catalystProposals';

export function useCatalystProposals(slug: string | null | undefined) {
  return useQuery({
    queryKey: ['catalyst-proposals', slug],
    queryFn: () => getCatalystProposals(slug ?? ''),
    enabled: Boolean(slug),
    retry: false,
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: false,
  });
}
