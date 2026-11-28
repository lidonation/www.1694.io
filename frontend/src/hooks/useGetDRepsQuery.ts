'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { dRepPhraseProcessor } from '@/lib';
import { getDReps } from '@/services';
import { useQuery } from '@tanstack/react-query';

export const useGetDRepsQuery = (
  s?: string,
  page?: number,
  sort?: string,
  order?: string,
  onChainStatus?: string,
  campaignStatus?: string,
  includeRetired?: string,
  type?: string,
  initialData?: Awaited<ReturnType<typeof getDReps>>,
) => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: [
      QUERY_KEYS.getAllDRepsKey,
      s,
      page,
      sort,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired,
      type,
    ],
    queryFn: async () => {
      const searchPhrase = dRepPhraseProcessor(s);
      return await getDReps(
        searchPhrase,
        page,
        sort,
        order,
        onChainStatus,
        campaignStatus,
        includeRetired,
        type,
      );
    },
    initialData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  return {
    DReps: data,
    isDRepsLoading: isLoading,
    isDRepsFetching: isFetching,
    isError,
    refetchDReps: refetch,
  };
};
