'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { QUERY_KEYS } from '@/constants/queryKeys';
import type { VoteAnchor } from '../../types/drep-votes';

export function useGetVoteRationale(anchor: VoteAnchor | null | undefined) {
  const { data, isLoading, error } = useQuery({
    queryKey: [QUERY_KEYS.getVoteRationaleKey, anchor?.url, anchor?.hash],
    queryFn: async () => {
      const response = await axiosInstance.get('/dreps/vote-rationale', {
        params: anchor,
      });
      return response.data;
    },
    enabled: Boolean(anchor?.url && anchor?.hash),
    retry: false,
    refetchOnWindowFocus: false,
  });
  return {
    metadata: data,
    isMetadataLoading: isLoading,
    metadataError: error ? 'Vote rationale unavailable' : null,
  };
}
