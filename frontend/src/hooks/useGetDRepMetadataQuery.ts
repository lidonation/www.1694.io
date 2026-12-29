'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
import { drepLookupId } from '@/lib/drepLookupId';

export const drepMetadataQuery = (voterId: string) => ({
  queryKey: [QUERY_KEYS.getDRepMetadataKey, voterId],
  queryFn: async () => getDRepMetadata(drepLookupId(voterId)),
});

export const useGetDRepMetadataQuery = (
  voterId: string,
  options: { staleTime?: number } = {},
) => {
  const { data, isLoading, error, refetch } = useQuery({
    ...drepMetadataQuery(voterId),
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
