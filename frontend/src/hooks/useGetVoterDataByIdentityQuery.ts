'use client';
import { getVoterDataByIdentity } from '@/services/requests/getVoterDataByIdentity';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

export const useVoterDataByIdentityQuery = (voterIdentity: string) => {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['voters', voterIdentity],
    queryFn: () => getVoterDataByIdentity({ voterIdentity }),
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
