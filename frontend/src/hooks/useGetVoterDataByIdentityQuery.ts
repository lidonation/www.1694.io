'use client';
import { voterQueryKey } from '@/components/voters/voterPresentation';
import { getVoterDataByIdentity } from '@/services/requests/getVoterDataByIdentity';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

export const useVoterDataByIdentityQuery = (voterIdentity: string) => {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: voterQueryKey(voterIdentity),
    queryFn: () => getVoterDataByIdentity({ voterIdentity }),
    staleTime: 30_000,
    enabled: !!voterIdentity,
    retry: (count, error) =>
      !(isAxiosError(error) && error.response?.status === 404) && count < 1,
    refetchOnWindowFocus: false,
  });
  return {
    voterData: data,
    isVoterDataLoading: isLoading,
    fetchError: error,
    refetch,
    isFetching,
  };
};
