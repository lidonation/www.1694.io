'use client';
import { useQuery } from '@tanstack/react-query';
import { getVoterGovActions } from '@/services/requests/getVoterGovActions';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { VoterGovActions } from '../../types/api';

export const useGetVoterGovActionsQuery = (
  voterIdentity: string,
  page?: number,
  drep?: string,
  perPage?: number,
  enabled = true,
) => {
  const query = useQuery<VoterGovActions>({
    queryKey: [
      QUERY_KEYS.getVoterGovActions,
      voterIdentity,
      page,
      drep,
      perPage,
    ],
    queryFn: ({ signal }) =>
      getVoterGovActions(voterIdentity, page, drep, perPage, signal),
    enabled: !!voterIdentity && enabled,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return {
    voterGovActions: query.data,
    isVoterGovActionsLoading: query.isLoading,
    isVoterGovActionsFetching: query.isFetching,
    voterGovActionsError: query.error,
    retryVoterGovActions: query.refetch,
  };
};
