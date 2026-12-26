'use client';
import { voterQueryKey } from '@/components/voters/voterPresentation';
import { getVoterDataByIdentity } from '@/services/requests/getVoterDataByIdentity';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

/**
 * The API knows no such voter: 404 for an address the chain has not seen, 400
 * for one of another network. A retry gets the same answer.
 */
export const isUnknownVoter = (error: unknown) =>
  isAxiosError(error) &&
  (error.response?.status === 404 || error.response?.status === 400);

export const useVoterDataByIdentityQuery = (voterIdentity: string) => {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: voterQueryKey(voterIdentity),
    queryFn: () => getVoterDataByIdentity({ voterIdentity }),
    staleTime: 30_000,
    enabled: !!voterIdentity,
    retry: (count, error) => !isUnknownVoter(error) && count < 1,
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
