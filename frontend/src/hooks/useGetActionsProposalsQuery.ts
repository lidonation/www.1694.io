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
  initialData?: CycleProposalList,
) => {
  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } =
    useQuery({
      queryKey: [QUERY_KEYS.getActionsProposalsKey, query],
      queryFn: async ({ signal }) => {
        const result = await getActionsProposals(query, signal);
        if (!signal.aborted) onResponse?.(result);
        return result;
      },
      initialData,
      retry: false,
      placeholderData: (previous, previousQuery) => {
        const old = previousQuery?.queryKey[1] as ProposalListQuery | undefined;
        if (!old) return undefined;
        const keys = new Set([...Object.keys(old), ...Object.keys(query)]);
        return [...keys].every(
          (key) => key === 'page' || old[key] === query[key],
        )
          ? previous
          : undefined;
      },
      refetchOnWindowFocus: false,
    });
  return {
    actionsProposals: data,
    isActionsProposalsLoading: isLoading,
    error,
    isFetching,
    isPlaceholderData,
    refetch,
  };
};
