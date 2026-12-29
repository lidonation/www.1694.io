'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { savedPageTime } from '@/lib/offline/savedView';
import { QUERY_KEYS } from '@/constants/queryKeys';
import type { VoteAnchor } from '../../types/drep-votes';

export function useGetVoteRationale(
  anchor: VoteAnchor | null | undefined,
  initialMetadata?: unknown,
) {
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: [QUERY_KEYS.getVoteRationaleKey, anchor?.url, anchor?.hash],
    queryFn: async ({ signal }) => {
      const response = await axiosInstance.get('/dreps/vote-rationale', {
        params: anchor,
        signal,
      });
      return response.data;
    },
    enabled: Boolean(anchor?.url && anchor?.hash),
    initialData: initialMetadata,
    initialDataUpdatedAt: savedPageTime,
    staleTime: initialMetadata === undefined ? 0 : 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return {
    metadata: data,
    isMetadataLoading: isFetching && data === undefined,
    metadataError: error ? 'Vote rationale unavailable' : null,
    retry: () => void refetch({ cancelRefetch: false }),
  };
}
