'use client';
import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../backend/src/common/drep-timeline.contract';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { useCallback, useState } from 'react';
import type { DRepTimelinePage } from '../../types/drep-timeline';
import {
  TIMELINE_SOURCES,
  type TimelineSource,
} from '../../../backend/src/common/drep-timeline.contract';
import {
  gapToFill,
  joinSourcePages,
  mergeSourcePages,
  newestFirst,
  type MergedTimelinePage,
  type SourceResults,
} from '@/lib/timelineSources';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import type { TimelineApiEpoch } from '../../types/drep-timeline';

type PageParameter = {
  cursor?: string;
  direction: 'older' | 'newer';
  /** Sources still to read in this direction; all when absent. */
  sources?: TimelineSource[];
};
type Page = MergedTimelinePage & { figuresObservation: number };
let figuresObservation = 0;
const pageKey = (scope: string, parameter: PageParameter) =>
  `${scope}|${parameter.direction}|${parameter.cursor ?? ''}`;
const seeded = (page: DRepTimelinePage): MergedTimelinePage => ({
  ...page,
  pendingSources: [],
  failedSources: [],
  olderSources: page.nextCursor ? [...TIMELINE_SOURCES] : [],
  newerSources: page.prevCursor ? [...TIMELINE_SOURCES] : [],
});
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
  const scope = JSON.stringify([
    idOrVoterId,
    filterValues,
    minItems,
    identity,
    options.initialCursor,
  ]);
  /** Pages still loading, as each source answers, so its entries show before the other's. */
  const [arrivals, setArrivals] = useState<
    ReadonlyMap<string, MergedTimelinePage>
  >(new Map());
  const publish = useCallback(
    (key: string, page: MergedTimelinePage | null) =>
      setArrivals((current) => {
        const next = new Map(current);
        if (page) next.set(key, page);
        else next.delete(key);
        return next;
      }),
    [],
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
            pages: [{ ...seeded(seed.page), figuresObservation: 0 }],
            pageParams: [
              {
                direction: 'older',
                cursor: options.initialCursor,
              } as PageParameter,
            ],
          }
        : undefined,
    staleTime: 30_000,
    queryFn: async ({ pageParam, signal }): Promise<Page> => {
      const id = isVotingOptionView(String(idOrVoterId))
        ? String(idOrVoterId)
        : convertDrepPhraseToCIP105(idOrVoterId as string);
      const direction = pageParam.direction;
      const key = pageKey(scope, pageParam);
      const asked = pageParam.sources ?? [...TIMELINE_SOURCES];
      const read = (source: TimelineSource, extra = {}) =>
        getDRepTimeline(id, {
          cursor: pageParam.cursor,
          anonymous: !signedIn,
          loadDirection: direction,
          filterValues,
          minItems,
          signal,
          sources: source,
          ...extra,
        });
      const results = Object.fromEntries(
        TIMELINE_SOURCES.map((source) => [
          source,
          { state: asked.includes(source) ? 'pending' : 'done' },
        ]),
      ) as SourceResults;
      const current = () => generation === sessionGeneration();
      const show = () => {
        if (current() && !signal.aborted)
          publish(key, mergeSourcePages(results, direction));
      };
      try {
        await Promise.all(
          asked.map((source) =>
            read(source).then(
              (page) => {
                results[source] = { state: 'loaded', page };
                // Once both answered, publish after identifying any missing window.
                if (asked.some((source) => results[source].state === 'pending'))
                  show();
              },
              () => {
                results[source] = { state: 'failed' };
              },
            ),
          ),
        );
        // A source whose window ended short fills the epochs the other returned.
        const [chain, site] = [results.chain, results.site];
        if (chain.state === 'loaded' && site.state === 'loaded')
          for (const [source, lagging, leading] of [
            ['chain', chain, site],
            ['site', site, chain],
          ] as const) {
            const through = gapToFill(lagging.page, leading.page, direction);
            if (through === null) continue;
            const cursor =
              direction === 'older'
                ? lagging.page.nextCursor
                : lagging.page.prevCursor;
            results[source] = { ...lagging, gap: 'pending' };
            show();
            try {
              const fill = await read(source, {
                cursor: cursor ?? undefined,
                throughEpoch: through,
              });
              results[source] = {
                state: 'loaded',
                page: joinSourcePages(lagging.page, fill, direction),
              };
              show();
            } catch {
              results[source] = { ...lagging, gap: 'failed' };
            }
          }
      } finally {
        publish(key, null);
      }
      if (!current()) throw new Error('Timeline session changed');
      if (asked.every((source) => results[source].state === 'failed'))
        throw new Error('Timeline unavailable');
      return {
        ...mergeSourcePages(results, direction),
        figuresObservation: ++figuresObservation,
      };
    },
    getNextPageParam: (page): PageParameter | undefined =>
      page.nextCursor
        ? {
            cursor: page.nextCursor,
            direction: 'older',
            sources: page.olderSources,
          }
        : undefined,
    getPreviousPageParam: (page): PageParameter | undefined =>
      page.prevCursor
        ? {
            cursor: page.prevCursor,
            direction: 'newer',
            sources: page.newerSources,
          }
        : undefined,
    enabled: !!idOrVoterId && filterValues !== null,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const loadedKeys = new Set(
    (query.data?.pageParams ?? []).map((parameter) =>
      pageKey(scope, parameter as PageParameter),
    ),
  );
  const inFlight = [...arrivals]
    .filter(([key]) => key.startsWith(`${scope}|`) && !loadedKeys.has(key))
    .map(([, page]) => page);
  const groups = new Map<number, TimelineApiEpoch>();
  for (const page of [...(query.data?.pages ?? []), ...inFlight]) {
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
  const epochs = [...groups.values()]
    .map((epoch) => ({
      ...epoch,
      items: epoch.items.toSorted(newestFirst),
    }))
    .toSorted((a, b) => b.epochNo - a.epochNo);
  const firstPage: MergedTimelinePage | undefined =
    query.data?.pages[0] ?? (query.isPending ? inFlight[0] : undefined);
  const failedSources = [
    ...new Set(query.data?.pages.flatMap((page) => page.failedSources) ?? []),
  ];
  // Later pages report loading at their own edge; only the first page names a source.
  const pendingSources = query.data
    ? []
    : (firstPage?.pendingSources ?? [...TIMELINE_SOURCES]);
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
    firstPage,
    /** Sources that could not be read for some loaded page; `query.refetch()` retries them. */
    failedSources,
    pendingSources,
    isError: query.isError,
    DRepActivity: epochs,
    epochs,
    isDRepActivityLoading:
      query.isLoading ||
      query.isFetchingNextPage ||
      query.isFetchingPreviousPage,
    isInitialLoad: query.isPending && !firstPage,
    hasNextPage: query.hasNextPage,
    hasPrevPage: query.hasPreviousPage,
    nextCursor,
    prevCursor,
    setCursor,
    setLoadDirection,
    loadDirection,
  };
};
