'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
import { drepLookupId } from '@/lib/drepLookupId';

export const useGetDRepMetadataQuery = (
  voterId: string,
  options: { staleTime?: number } = {},
) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [QUERY_KEYS.getDRepMetadataKey, voterId],
    queryFn: async () => {
      const lookupId = drepLookupId(voterId);
      return await getDRepMetadata(lookupId);
    },
    enabled: !!voterId,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: options.staleTime,
  });

  return {
    metadata: data,
    isMetadataLoading: isLoading,
    metadataError: error,
    refetchMetadata: refetch,
  };
};
