'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
import { convertDrepPhraseToCIP105 } from '@/lib';

export const useGetDRepMetadataQuery = (voterId: string) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [QUERY_KEYS.getDRepMetadataKey, voterId],
    queryFn: async () => {
      const cip105Id = convertDrepPhraseToCIP105(voterId);
      return await getDRepMetadata(cip105Id);
    },
    enabled: !!voterId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return {
    metadata: data,
    isMetadataLoading: isLoading,
    metadataError: error,
    refetchMetadata: refetch,
  };
};
