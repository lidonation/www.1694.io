'use client';
import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../backend/src/common/drep-timeline.contract';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { useState } from 'react';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import type { TimelineApiEpoch } from '../../types/drep-timeline';

type PageParameter = { cursor?: string; direction: 'older' | 'newer' };
let figuresObservation = 0;
export const useGetDRepTimelineQuery = (
  idOrVoterId: string | string[] | undefined,
  filterValues?: string[],
  minItems = TIMELINE_DEFAULT_MIN_ITEMS,
) => {
  const { isAuthenticated, accountInfo } = useAuth();
  const generation = sessionGeneration();
  const [loadDirection, setLoadDirection] = useState<'older' | 'newer'>(
    'older',
  );
  const query = useInfiniteQuery({
    queryKey: [
      QUERY_KEYS.getDRepTimelineKey,
      idOrVoterId,
      filterValues,
      minItems,
      isAuthenticated,
      accountInfo?.stakeKeyBech32,
      generation,
    ],
    initialPageParam: { direction: 'older' } as PageParameter,
    queryFn: async ({ pageParam, signal }) => {
      const result = await getDRepTimeline(
        convertDrepPhraseToCIP105(idOrVoterId as string),
        {
          cursor: pageParam.cursor,
          loadDirection: pageParam.direction,
          filterValues,
          minItems,
          signal,
        },
      );
      if (generation !== sessionGeneration())
        throw new Error('Timeline session changed');
      return { ...result, figuresObservation: ++figuresObservation };
    },
    getNextPageParam: (page): PageParameter | undefined =>
      page.nextCursor
        ? { cursor: page.nextCursor, direction: 'older' }
        : undefined,
    getPreviousPageParam: (page): PageParameter | undefined =>
      page.prevCursor
        ? { cursor: page.prevCursor, direction: 'newer' }
        : undefined,
    enabled: !!idOrVoterId && filterValues !== null,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const groups = new Map<number, TimelineApiEpoch>();
  for (const page of query.data?.pages ?? []) {
    for (const epoch of page.epochs) {
      const previous = groups.get(epoch.epochNo);
      const items = new Map(
        (previous?.items ?? []).map((item) => [item.id, item]),
      );
      for (const item of epoch.items) {
        if (
          item.type === 'note' &&
          !isAuthenticated &&
          item.visibility !== 'everyone'
        )
          continue;
        items.set(item.id, item);
      }
      groups.set(epoch.epochNo, { ...epoch, items: [...items.values()] });
    }
  }
  const epochs = [...groups.values()].toSorted((a, b) => b.epochNo - a.epochNo);
  const nextCursor = query.data?.pages.at(-1)?.nextCursor ?? null;
  const prevCursor = query.data?.pages[0]?.prevCursor ?? null;
  const setCursor = (cursor: string | undefined) => {
    if (cursor && cursor === prevCursor) void query.fetchPreviousPage();
    else if (cursor && cursor === nextCursor) void query.fetchNextPage();
  };
  // Page order is historical, not request order. A later older-page response
  // can observe a new source generation, whose counter need not be greater.
  const figuresSource = query.data?.pages.toSorted(
    (left, right) => right.figuresObservation - left.figuresObservation,
  )[0];
  return {
    figuresSource,
    firstPage: query.data?.pages[0],
    isError: query.isError,
    DRepActivity: epochs,
    epochs,
    isDRepActivityLoading:
      query.isLoading ||
      query.isFetchingNextPage ||
      query.isFetchingPreviousPage,
    isInitialLoad: query.isPending,
    hasNextPage: query.hasNextPage,
    hasPrevPage: query.hasPreviousPage,
    nextCursor,
    prevCursor,
    setCursor,
    setLoadDirection,
    loadDirection,
  };
};
