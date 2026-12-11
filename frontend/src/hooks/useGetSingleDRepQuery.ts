'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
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
      const cip105Id = convertDrepPhraseToCIP105(drepId);
      return await getSingleDRepViaVoterId(cip105Id);
    },
    enabled: !!drepId,
    initialData,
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
