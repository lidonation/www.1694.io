'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { getVoterClaimedProfiles } from '@/services/requests/getVoterClaimedProfiles';
import { getSessionClaimedProfiles } from '@/services/requests/getSessionClaimedProfiles';
import { useQuery } from '@tanstack/react-query';

export const useGetVoterClaimedProfilesQuery = (
  drepId?: string,
  stakeKey?: string,
) => {
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    // Session claims ignore drepId, so key them by session alone to share one request.
    queryKey: stakeKey
      ? [QUERY_KEYS.getVoterClaimedProfilesKey, 'session', stakeKey]
      : [QUERY_KEYS.getVoterClaimedProfilesKey, drepId],
    queryFn: async () => {
      if (stakeKey) return getSessionClaimedProfiles();
      const cip105Id = convertDrepPhraseToCIP105(drepId);
      return await getVoterClaimedProfiles(cip105Id);
    },
    enabled: !!drepId || !!stakeKey,
    refetchOnWindowFocus: false,
  });

  return {
    claimedProfiles: data,
    isClaimedProfilesLoading: isLoading,
    isClaimedProfilesFetching: isFetching,
    refetch,
    fetchError: error as any,
  };
};
