'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { getActionProposalPoll } from '@/services/requests/getActionProposalPoll';

export const useGetActionProposalPollQuery = (id: number | undefined) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: [QUERY_KEYS.getActionProposalPollKey, id],
    queryFn: async () => await getActionProposalPoll(id),
    enabled: !!id,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  return { poll: data, isPollLoading: isLoading, isPollError: isError };
};
