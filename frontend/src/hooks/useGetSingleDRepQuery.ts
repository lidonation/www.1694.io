'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { drepLookupId } from '@/lib/drepLookupId';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { savedPageTime } from '@/lib/offline/savedView';
import { useQuery } from '@tanstack/react-query';
import type { SingleDRep } from '../../types/api';

export const useGetSingleDRepQuery = (
  drepId?: string,
  // A record the server already resolved, so the first render has data.
  initialData?: SingleDRep,
) => {
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: [QUERY_KEYS.getSingleDRepKey, drepId],
    queryFn: async () => {
      const lookupId = drepLookupId(drepId);
      return await getSingleDRepViaVoterId(lookupId);
    },
    enabled: !!drepId,
    initialData,
    initialDataUpdatedAt: savedPageTime,
    refetchOnWindowFocus: false,
  });

  return {
    dRep: data,
    isDRepLoading: isLoading,
    isDRepFetching: isFetching,
    refetch,
    fetchError: error as any,
  };
};
