'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import {
  getActionsProposals,
  type ProposalListQuery,
  type CycleProposalList,
} from '@/services/requests/getActionsProposals';

export const useGetActionsProposalsQuery = (
  query: ProposalListQuery = {},
  onResponse?: (data: CycleProposalList) => void,
) => {
  const { data, isLoading, error } = useQuery({
    queryKey: [QUERY_KEYS.getActionsProposalsKey, query],
    queryFn: async ({ signal }) => {
      const result = await getActionsProposals(query, signal);
      if (!signal.aborted) onResponse?.(result);
      return result;
    },
    refetchOnWindowFocus: false,
  });
  return {
    actionsProposals: data,
    isActionsProposalsLoading: isLoading,
    error,
  };
};
