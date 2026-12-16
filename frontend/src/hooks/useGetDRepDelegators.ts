'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { drepLookupId } from '@/lib/drepLookupId';
import type { DelegatorOrder } from '@/lib/delegators';
import { getDRepDelegators } from '@/services/requests/getDRepDelegatorsList';

export const useGetDRepDelegatorsQuery = (
  voterId: string,
  order: DelegatorOrder,
) => {
  const client = useQueryClient();
  const queryKey = [QUERY_KEYS.getDrepDelegators, voterId, order];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => {
      const lookupId = drepLookupId(voterId);
      return getDRepDelegators(lookupId, { order, after: pageParam });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!voterId,
    refetchOnWindowFocus: false,
  });
  const isNextPageError = query.isFetchNextPageError;
  return {
    pages: query.data?.pages ?? [],
    hasNextPage: query.hasNextPage,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isPaused: query.isPaused,
    isFetchingNextPage: query.isFetchingNextPage,
    isError: query.isError,
    isNextPageError,
    /** The gateway no longer accepts this position; only a fresh read can continue. */
    isStaleCursor:
      isNextPageError &&
      isAxiosError(query.error) &&
      query.error.response?.status === 400,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
    restart: () => client.resetQueries({ queryKey, exact: true }),
  };
};
