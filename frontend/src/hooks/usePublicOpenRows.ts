'use client';

import { useQuery } from '@tanstack/react-query';
import { publicOpenRows } from '@/lib/homeOpenActions';
import { getGovernanceActions } from '@/services/requests/governanceActions';

const unavailable = (): never => {
  throw new Error('unavailable');
};

/** Live actions by soonest close, shared by Home and the 404 page so both read one cache entry. */
export function usePublicOpenRows(enabled = true) {
  return useQuery({
    queryKey: ['home-open-actions', 'public'],
    enabled,
    queryFn: async ({ signal }) => {
      const result = await getGovernanceActions(
        { q: '', status: 'voting', sort: 'ending', page: 1 },
        signal,
      );
      return result.kind === 'ok' ? publicOpenRows(result.data) : unavailable();
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
}
