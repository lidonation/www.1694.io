'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { currentDelegation } from '../../types/api';
import { getAdaHolderCurrentDelegation } from '@/services/requests/getAdaHolderCurrentDelegation';
import { useQuery } from '@tanstack/react-query';

export const useGetAdaHolderCurrentDelegationQuery = (
  stakeKey: string | undefined,
) => {
  const { data, isLoading, isError } = useQuery<currentDelegation>({
    queryKey: [QUERY_KEYS.getAdaHolderCurrentDelegationKey, stakeKey],
    queryFn: async () => await getAdaHolderCurrentDelegation(stakeKey),
    enabled: !!stakeKey,
    refetchOnWindowFocus: false,
  });

  return {
    currentDelegation: data,
    isCurrentDelegationLoading: isLoading,
    isCurrentDelegationError: isError,
  };
};
