'use client';
import { useQuery } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { getDRepGovActionsVotes } from '@/services/requests/getDRepGovActionsVotes';
import { convertDrepPhraseToCIP105 } from '@/lib';
import {
  DREP_VOTES_PAGE_SIZE,
  type DRepVotesFilters,
} from '../../types/drep-votes';

export const useGetDRepGovActionsVotesQuery = (
  voterId: string,
  page = 1,
  perPage = DREP_VOTES_PAGE_SIZE,
  filters: DRepVotesFilters = {},
) => {
  const { data, isLoading } = useQuery({
    queryKey: [
      QUERY_KEYS.getDRepGovActionsVotesKey,
      voterId,
      page,
      perPage,
      filters,
    ],
    queryFn: async () => {
      const cip105Id = convertDrepPhraseToCIP105(voterId);
      return await getDRepGovActionsVotes(cip105Id, page, perPage, filters);
    },
    enabled: !!voterId,
    refetchOnWindowFocus: false,
  });

  return { govActions: data, isGovActionsLoading: isLoading };
};
