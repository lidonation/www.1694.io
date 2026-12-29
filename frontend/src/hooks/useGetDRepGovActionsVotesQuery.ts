'use client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { getDRepGovActionsVotes } from '@/services/requests/getDRepGovActionsVotes';
import { savedPageTime } from '@/lib/offline/savedView';
import { drepLookupId } from '@/lib/drepLookupId';
import {
  DREP_VOTES_PAGE_SIZE,
  type DRepVotesFilters,
  type DRepGovActionsVotes,
} from '../../types/drep-votes';

export const useGetDRepGovActionsVotesQuery = (
  voterId: string,
  page = 1,
  perPage = DREP_VOTES_PAGE_SIZE,
  filters: DRepVotesFilters = {},
  options: { enabled?: boolean; initialData?: DRepGovActionsVotes } = {},
) => {
  const query = useQuery({
    queryKey: [
      QUERY_KEYS.getDRepGovActionsVotesKey,
      voterId,
      page,
      perPage,
      filters,
    ],
    queryFn: async ({ signal }) => {
      const lookupId = drepLookupId(voterId);
      return await getDRepGovActionsVotes(
        lookupId,
        page,
        perPage,
        filters,
        signal,
      );
    },
    initialData: options.initialData,
    initialDataUpdatedAt: savedPageTime,
    placeholderData: (previous, old) =>
      old?.queryKey[1] === voterId ? previous : undefined,
    enabled: !!voterId && options.enabled !== false,
    refetchOnMount: options.initialData === undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const [successful, setSuccessful] = useState({
    voterId,
    data: options.initialData,
  });
  if (
    successful.voterId !== voterId ||
    (query.data && !query.isPlaceholderData && query.data !== successful.data)
  )
    setSuccessful({ voterId, data: query.data });
  const retained = successful.voterId === voterId ? successful.data : undefined;
  return {
    govActions: query.data ?? retained,
    isGovActionsLoading: query.isLoading,
    isGovActionsFetching: query.isFetching,
    govActionsError: query.error,
    isPlaceholderData:
      query.isPlaceholderData || (!query.data && Boolean(retained)),
    retryGovActions: query.refetch,
  };
};
