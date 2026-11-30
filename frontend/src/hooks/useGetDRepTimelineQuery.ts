'use client';
import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../backend/src/common/drep-timeline.contract';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { useState } from 'react';
import type { DRepTimelinePage } from '../../types/drep-timeline';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import type { TimelineApiEpoch } from '../../types/drep-timeline';

type PageParameter = { cursor?: string; direction: 'older' | 'newer' };
let figuresObservation = 0;
export const useGetDRepTimelineQuery = (
  idOrVoterId: string | string[] | undefined,
  filterValues?: string[],
  minItems = TIMELINE_DEFAULT_MIN_ITEMS,
  options: { initialCursor?: string; initialPage?: DRepTimelinePage } = {},
) => {
  const { isAuthenticated, accountInfo } = useAuth();
  const generation = sessionGeneration();
  const signedIn = isAuthenticated && generation !== null;
  const identity = `${isAuthenticated}:${accountInfo?.stakeKeyBech32 ?? ''}:${generation}`;
  const [seed, setSeed] = useState({
    identity,
    page: options.initialPage,
    cursor: options.initialCursor,
  });
  if (seed.identity !== identity)
    setSeed({ identity, page: undefined, cursor: undefined });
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
      options.initialCursor,
    ],
    initialPageParam: {
      direction: 'older',
      cursor: options.initialCursor,
    } as PageParameter,
    initialData:
      !signedIn &&
      options.initialPage !== undefined &&
      options.initialPage === seed.page &&
      seed.identity === identity &&
      seed.cursor === options.initialCursor &&
      seed.page
        ? {
            pages: [{ ...seed.page, figuresObservation: 0 }],
            pageParams: [
              {
                direction: 'older',
                cursor: options.initialCursor,
              } as PageParameter,
            ],
          }
        : undefined,
    staleTime: 30_000,
    queryFn: async ({ pageParam, signal }) => {
      const result = await getDRepTimeline(
        isVotingOptionView(String(idOrVoterId))
          ? String(idOrVoterId)
          : convertDrepPhraseToCIP105(idOrVoterId as string),
        {
          cursor: pageParam.cursor,
          anonymous: !signedIn,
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
    retry: false,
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
        if (item.type === 'note' && !signedIn && item.visibility !== 'everyone')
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
  // Historical page order is not response order, including generation resets.
  const figuresSource = query.data?.pages.toSorted(
    (left, right) => right.figuresObservation - left.figuresObservation,
  )[0];
  return {
    query,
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
