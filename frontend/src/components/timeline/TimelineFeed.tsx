'use client';
import { useEndlessPaging } from '@/hooks/useEndlessPaging';
import { useTimelineHeadingClearance } from '@/hooks/useTimelineHeadingClearance';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Button as UiButton } from '@ui-sdk/react/button';
import type { ReactNode } from 'react';
import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../../backend/src/common/drep-timeline.contract';
import { profileTabPath } from '@/lib/profileTabs';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { BackToTop } from '@/components/ui/BackToTop';
import { Alert } from '@/components/ui/Alert';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { timelineIsStale, timelineMissingDetails } from '@/lib/timelineStates';
import { DateValue } from '@/components/formatting/Values';
import { ChainSourceNotice } from './ChainSourceNotice';
import { TimelineShowFilters } from './TimelineShowFilters';
import { pulseCategoryUrl } from '@/lib/pulseFilterAddress';
import { Link } from '@/components/ui/Link';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import {
  allTimelineCategories,
  epochHeadingId,
  groupEmptyEpochs,
  isTimelineDelegation,
  timelineCategories,
  timelineEventCount,
  toggleTimelineCategory,
} from '@/lib/timeline';
import type { TimelineOpening } from '@/services/requests/getPublicTimeline';
import { TimelineEntry } from './TimelineEntry';
import { TimelineEpochGroup } from './TimelineEpochGroup';
import { TimelineSideColumn } from './TimelineSideColumn';
import {
  useArrivalAnchor,
  useTimelineArrivals,
} from '@/hooks/useTimelineArrivals';
import './timeline.css';

const categoryLabels = {
  va: 'votes',
  d: 'delegations',
  n: 'notes',
  p: 'polls',
} as const;
type Direction = 'older' | 'newer';
const control = cx(
  'type-label min-h-11 cursor-pointer rounded-pill px-space-3',
  outlinedControl,
);

export function TimelineFeed({
  drepId,
  opening = {},
}: {
  drepId: string;
  opening?: TimelineOpening;
}) {
  const params = useSearchParams();
  const category = params.get('category');
  return (
    <TimelineFeedSession
      key={drepId}
      drepId={drepId}
      category={category}
      opening={opening}
    />
  );
}

function TimelineFeedSession({
  drepId,
  category,
  opening,
}: {
  drepId: string;
  category: string | null;
  opening: TimelineOpening;
}) {
  const t = useTranslations('timeline');
  const automatic = isVotingOptionView(drepId);
  const selected = useMemo(() => timelineCategories(category), [category]);
  const filters = useMemo(() => {
    if (automatic) return ['d'];
    if (allTimelineCategories(selected)) return undefined;
    return selected;
  }, [automatic, selected]);
  const [position, setPosition] = useState(
    opening.resolved ?? opening.requested,
  );
  const [lastCategory, setLastCategory] = useState(category);
  const [seedAllowed, setSeedAllowed] = useState(true);
  if (lastCategory !== category) {
    setLastCategory(category);
    setPosition(undefined);
    setSeedAllowed(false);
  }
  const [announcement, setAnnouncement] = useState('');
  const [filterNotice, setFilterNotice] = useState<{
    category: string | null;
    reset: boolean;
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const older = useRef<HTMLDivElement>(null);
  const newer = useRef<HTMLDivElement>(null);
  const statusOlder = useRef<HTMLDivElement>(null);
  const statusNewer = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const flight = useRef(false);
  const anchor = useRef<{ element: Element; documentTop: number } | null>(null);
  const result = useGetDRepTimelineQuery(
    drepId,
    filters,
    TIMELINE_DEFAULT_MIN_ITEMS,
    {
      initialCursor: lastCategory === category ? position : undefined,
      initialPage:
        seedAllowed &&
        lastCategory === category &&
        position === (opening.resolved ?? opening.requested)
          ? opening.page
          : undefined,
    },
  );
  const { query, firstPage: page, figuresSource = page } = result;
  const epochs = useMemo(
    () =>
      result.epochs.map((epoch) => ({
        ...epoch,
        items: epoch.items.filter((item) => {
          const delegation = isTimelineDelegation(item.type);
          if (automatic) return delegation;
          if (item.type === 'voting_activity') return selected.includes('va');
          if (item.type === 'poll_response') return selected.includes('p');
          if (item.type === 'budget_ballot_vote') return selected.includes('b');
          if (item.type === 'note') return selected.includes('n');
          if (delegation) return selected.includes('d');
          // Profile events answer to no chip, so every filtered view keeps them.
          return true;
        }),
      })),
    [result.epochs, automatic, selected],
  );
  const displayEpochs = groupEmptyEpochs(epochs);
  const visibleEntries = useMemo(
    () => epochs.flatMap((epoch) => epoch.items),
    [epochs],
  );
  const arrivals = useTimelineArrivals(
    visibleEntries,
    `${drepId}|${category ?? ''}|${position ?? ''}`,
  );
  useArrivalAnchor(feed, visibleEntries.map((entry) => entry.id).join('\n'));
  const ready = !result.isInitialLoad && !!page;
  const hasList =
    ready && page.hasActivity === true && (page.matchingEventCount ?? 0) > 0;
  const { failedSources = [], pendingSources = [] } = result;
  const sourceName = (source: string) =>
    t(source === 'chain' ? 'chainSource' : 'siteSource');
  const delegationsUnavailable =
    ready &&
    !pendingSources.includes('chain') &&
    !failedSources.includes('chain') &&
    page.completeness?.delegations?.state === 'unavailable' &&
    (automatic || selected.includes('d'));
  // Verified history with a stated edge: only the epochs past it are noted.
  const delegationGap =
    ready &&
    !pendingSources.includes('chain') &&
    !failedSources.includes('chain') &&
    (automatic || !selected.length || selected.includes('d'))
      ? page.completeness?.delegations
      : undefined;
  // Only unavailable delegations were asked for: that is unknown, not empty.
  const onlyUnavailable =
    delegationsUnavailable &&
    (automatic || (selected.length === 1 && selected[0] === 'd')) &&
    !page.matchingEventCount;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const frame = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 60_000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, []);
  const stale =
    hasList && now !== null && timelineIsStale(figuresSource ?? page, now);
  const missingDetails = hasList && timelineMissingDetails(epochs);
  let status = '';
  if (query.isError && !page) status = t('listError');
  else if (onlyUnavailable) status = t('delegationsUnavailable');
  else if (ready && page.hasActivity === false) status = t('noActivity');
  else if (ready && page.matchingEventCount === 0) status = t('noMatches');
  else if (failedSources.length)
    status = t('sourceFailed', { source: sourceName(failedSources[0]) });
  else if (query.isFetchNextPageError) status = t('failedOlder');
  else if (query.isFetchPreviousPageError) status = t('failedNewer');
  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnnouncement(status));
    return () => cancelAnimationFrame(frame);
  }, [status]);
  const first = Math.max(
    ...(query.data?.pages.map((value) =>
      Math.max(value.firstEpoch ?? 0, value.lastEpoch ?? 0),
    ) ?? [0]),
  );
  const last = Math.min(
    ...(query.data?.pages.map((value) =>
      Math.min(value.firstEpoch ?? Infinity, value.lastEpoch ?? Infinity),
    ) ?? [0]),
  );

  const load = useCallback(
    async (direction: Direction, retry = false) => {
      if (flight.current || query.isFetching) return;
      if (
        direction === 'older'
          ? !query.hasNextPage || (query.isFetchNextPageError && !retry)
          : !query.hasPreviousPage || (query.isFetchPreviousPageError && !retry)
      )
        return;
      flight.current = true;
      if (retry)
        (direction === 'older' ? statusOlder : statusNewer).current?.focus();
      if (direction === 'newer') {
        const element = [
          ...(feed.current?.querySelectorAll('[data-entry-id]') ?? []),
        ].find((node) => node.getBoundingClientRect().bottom > 0);
        if (element)
          anchor.current = {
            element,
            documentTop: element.getBoundingClientRect().top + window.scrollY,
          };
      }
      const known = new Set(result.epochs.map((epoch) => epoch.epochNo));
      const requestedCategory = new URL(window.location.href).searchParams.get(
        'category',
      );
      try {
        const fetched = await (direction === 'older'
          ? query.fetchNextPage({ cancelRefetch: false })
          : query.fetchPreviousPage({ cancelRefetch: false }));
        if (
          fetched.isError ||
          new URL(window.location.href).searchParams.get('category') !==
            requestedCategory
        )
          return;
        const added =
          fetched.data?.pages
            .flatMap((value) => value.epochs)
            .filter((epoch) => !known.has(epoch.epochNo)) ?? [];
        const unique = [
          ...new Map(added.map((epoch) => [epoch.epochNo, epoch])).values(),
        ];
        if (unique.length)
          setAnnouncement(
            `${t('added', { count: unique.reduce((n, epoch) => n + timelineEventCount(epoch.items), 0), first: Math.max(...unique.map((epoch) => epoch.epochNo)), last: Math.min(...unique.map((epoch) => epoch.epochNo)) })}${direction === 'older' && !fetched.hasNextPage ? ` ${t('startAdded')}` : ''}`,
          );
      } finally {
        flight.current = false;
      }
    },
    [query, result.epochs, t],
  );

  useEffect(() => {
    root.current?.setAttribute('data-timeline-hydrated', 'true');
  }, []);

  useLayoutEffect(() => {
    const saved = anchor.current;
    if (!saved || query.isFetchingPreviousPage) return;
    if (saved.element.isConnected)
      window.scrollBy({
        top:
          saved.element.getBoundingClientRect().top +
          window.scrollY -
          saved.documentTop,
        behavior: 'instant',
      });
    anchor.current = null;
  }, [query.data, query.isFetchingPreviousPage]);

  useEndlessPaging({
    older,
    newer,
    olderEnabled:
      hasList &&
      query.hasNextPage &&
      !query.isFetching &&
      !query.isFetchNextPageError,
    newerEnabled:
      hasList &&
      query.hasPreviousPage &&
      !query.isFetching &&
      !query.isFetchPreviousPageError,
    load,
    margin: '240px 0px',
  });

  useEffect(() => {
    if (!ready || opened.current || !position) return;
    const heading = feed.current?.querySelector<HTMLElement>(
      `#${epochHeadingId(Number(position))}`,
    );
    if (!heading) return;
    opened.current = true;
    heading.scrollIntoView({ block: 'start', behavior: 'instant' });
    heading.focus({ preventScroll: true });
  }, [ready, position, query.data]);

  const clearFocusedEntry = useTimelineHeadingClearance(feed, query.data);

  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const groups = [
        ...(feed.current?.querySelectorAll<HTMLElement>(
          '[data-timeline-epoch]',
        ) ?? []),
      ];
      const active =
        groups.find(
          (element) =>
            element.getBoundingClientRect().top <= 65 &&
            element.getBoundingClientRect().bottom > 65,
        ) ??
        groups.find(
          (element) =>
            element.getBoundingClientRect().top >= 0 &&
            element.getBoundingClientRect().top < innerHeight,
        );
      if (!active) return;
      const url = new URL(window.location.href);
      const epoch = active.dataset.timelineEpoch!;
      if (Number(epoch) === page?.chainEpoch) url.searchParams.delete('cursor');
      else url.searchParams.set('cursor', epoch);
      if (url.href !== window.location.href)
        window.history.replaceState(window.history.state, '', url);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    // Do not rewrite an opening address until its focus/scroll has settled.
    schedule();
    return () => {
      window.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
    };
  }, [ready, query.data, page?.chainEpoch]);

  useEffect(() => {
    if (!ready || !filterNotice || category !== filterNotice.category) return;
    const names = selected
      .map((chip) => t(categoryLabels[chip]).toLocaleLowerCase())
      .join(', ');
    const frame = requestAnimationFrame(() => {
      setAnnouncement(
        `${filterNotice.reset ? `${t('allAgain')} ` : ''}${t('filterCount', { kinds: names, count: page?.matchingEventCount ?? 0 })}`,
      );
      setFilterNotice(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, category, selected, page?.matchingEventCount, t, filterNotice]);

  const filter = (chip: (typeof selected)[number]) => {
    const currentUrl = new URL(window.location.href);
    const current = timelineCategories(currentUrl.searchParams.get('category'));
    const next = toggleTimelineCategory(current, chip);
    const nextCategory = allTimelineCategories(next) ? null : next.join(',');
    anchor.current = null;
    const url = pulseCategoryUrl(currentUrl, next, 'cursor');
    const reset = current.length === 1 && current.includes(chip);
    setFilterNotice({ category: nextCategory, reset });
    // Next copies its router state for external URL edits and updates search params.
    window.history.replaceState(null, '', url);
    root.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const latest = () => {
    opened.current = false;
    setPosition(undefined);
    setSeedAllowed(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('cursor');
    window.history.replaceState(window.history.state, '', url);
    feed.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const showAllActivity = () => {
    setSeedAllowed(false);
    setPosition(undefined);
    const url = new URL(window.location.href);
    url.searchParams.delete('category');
    url.searchParams.delete('cursor');
    setFilterNotice({ category: null, reset: true });
    window.history.replaceState(null, '', url);
  };
  const endStatus = (direction: Direction) => {
    const busy =
      direction === 'older'
        ? query.isFetchingNextPage
        : query.isFetchingPreviousPage;
    const failed =
      direction === 'older'
        ? query.isFetchNextPageError
        : query.isFetchPreviousPageError;
    const hasMore =
      direction === 'older' ? query.hasNextPage : query.hasPreviousPage;
    if (!hasList || !hasMore) return null;
    const loadingKey = direction === 'older' ? 'loadingOlder' : 'loadingNewer';
    const failedKey = direction === 'older' ? 'failedOlder' : 'failedNewer';
    let content: ReactNode = t(
      direction === 'older' ? 'olderReady' : 'newerReady',
    );
    if (failed)
      content = (
        <>
          {t(failedKey)}
          <UiButton
            className={control}
            onClick={() => void load(direction, true)}
          >
            {t('retry')}
          </UiButton>
        </>
      );
    if (busy) content = t(loadingKey);
    return (
      <div
        ref={direction === 'older' ? statusOlder : statusNewer}
        tabIndex={-1}
        className="type-body-small text-text-secondary outline-focus-ring gap-space-3 py-space-3 flex min-h-11 flex-wrap items-center"
      >
        {content}
      </div>
    );
  };
  const startEpoch = page?.registrationEpoch ?? page?.recordStartEpoch;
  const option = t(
    drepId === AutomatedVotingOptionDelegationId.abstain
      ? 'abstain'
      : 'noConfidence',
  );
  let source: ReactNode = t('unknownUpdate');
  if (page?.chainEpoch !== null && page?.chainEpoch !== undefined)
    source = t('noUpdate', { epoch: page.chainEpoch });
  if (page?.updatedAt)
    source = (
      <>
        {t('updated')} <DateValue value={page.updatedAt} epoch={page.epoch} />
      </>
    );
  const fallbackKey =
    Number(opening.requested) > (page?.chainEpoch ?? 0)
      ? 'afterLatest'
      : 'fallback';
  let startText = t('startUnknown');
  if (startEpoch !== null && startEpoch !== undefined) {
    if (automatic)
      startText = t('startAutomatic', { epoch: startEpoch, option });
    else if (
      page?.registrationEpoch !== null &&
      page?.registrationEpoch !== undefined
    )
      startText = t('startRegistered', { epoch: startEpoch });
    else startText = t('startEarliest', { epoch: startEpoch });
  }
  const unplacedCount = page?.completeness?.unplacedVoteCount ?? 0;
  const renderActivity = () => {
    if (result.isInitialLoad)
      return (
        <LoadingPlaceholder label={t('listLoading')}>
          {[0, 1, 2].map((key) => (
            <div key={key} className="space-y-space-3 py-space-4">
              <Skeleton className="h-5 w-32" />
              <div className="border-border-subtle rounded-large space-y-space-3 p-space-5 border">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
          ))}
        </LoadingPlaceholder>
      );
    if (query.isError && !page)
      return (
        <StatePanel
          title={t('listError')}
          actions={
            position
              ? [
                  { children: t('retry'), onClick: () => void query.refetch() },
                  {
                    children: t('latest'),
                    variant: 'secondary',
                    onClick: latest,
                  },
                ]
              : [{ children: t('retry'), onClick: () => void query.refetch() }]
          }
        >
          {t('errorHelp')}
        </StatePanel>
      );
    // Unknown while a source is loading or has failed: never an empty history.
    if (page?.hasActivity === undefined || onlyUnavailable) return null;
    if (!page.hasActivity)
      return <StatePanel title={t('noActivity')}>{t('emptyHelp')}</StatePanel>;
    if (page.matchingEventCount === 0)
      return (
        <StatePanel
          title={t('noMatches')}
          actions={[
            { children: t('showAllActivity'), onClick: showAllActivity },
          ]}
        >
          {t('filterHelp')}
        </StatePanel>
      );
    return displayEpochs.map((epoch) => {
      if (!epoch.items.length)
        return (
          <p
            key={epoch.epochNo}
            data-timeline-epoch={epoch.epochNo}
            className="type-caption text-text-secondary border-border-subtle py-space-4 border-b"
          >
            {t(epoch.emptyThrough === undefined ? 'emptyEpoch' : 'emptyRun', {
              epoch: epoch.epochNo,
              newest: epoch.epochNo,
              oldest: epoch.emptyThrough ?? epoch.epochNo,
            })}
          </p>
        );
      return (
        <TimelineEpochGroup
          key={epoch.epochNo}
          epoch={epoch}
          chainEpoch={page.chainEpoch}
          opening={String(epoch.epochNo) === position}
        >
          {epoch.items.map((entry) => (
            <TimelineEntry
              key={entry.id}
              entry={entry}
              drepId={drepId}
              chainEpoch={page.chainEpoch}
              arrival={arrivals.get(entry.id)}
            />
          ))}
        </TimelineEpochGroup>
      );
    });
  };
  return (
    <div
      onFocusCapture={clearFocusedEntry}
      ref={root}
      className="text-text-primary min-w-0 [overflow-anchor:none]"
    >
      {hasList && position ? (
        <div className="mb-space-4 gap-space-3 flex flex-wrap items-center">
          <UiButton
            className={cx('min-h-11 underline', focusRing)}
            onClick={latest}
          >
            {t('latest')}
          </UiButton>
        </div>
      ) : null}
      <ChainSourceNotice update={source} />
      {!automatic ? (
        <TimelineShowFilters selected={selected} onToggle={filter} />
      ) : null}
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </p>
      <div
        className={
          hasList
            ? 'wide:gap-space-7 gap-space-5 grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_18.75rem]'
            : 'min-w-0'
        }
      >
        <div ref={feed} tabIndex={-1} className="min-w-0 outline-none">
          <BackToTop list={feed} />
          {position &&
          opening.requested &&
          opening.resolved &&
          opening.requested !== opening.resolved ? (
            <p className="bg-status-info-bg text-status-info mb-space-4 p-space-3 rounded-small">
              {t(fallbackKey, {
                requested: opening.requested,
                resolved: opening.resolved,
              })}
            </p>
          ) : null}
          {stale && (
            <div className="mb-space-4">
              <Alert kind="warning" title={t('staleTitle')}>
                {t('staleHelp')}{' '}
                {figuresSource?.updatedAt ? (
                  <>
                    {t('updated')}{' '}
                    <DateValue
                      value={figuresSource.updatedAt}
                      epoch={figuresSource.epoch}
                    />
                    .{' '}
                  </>
                ) : (
                  t('unknownUpdate')
                )}{' '}
                <UiButton
                  className={control}
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  {t('checkAgain')}
                </UiButton>
              </Alert>
            </div>
          )}
          {missingDetails && (
            <div className="mb-space-4">
              <Alert kind="warning" title={t('detailsTitle')}>
                {t('detailsHelp')}
              </Alert>
            </div>
          )}
          {failedSources.map((source) => (
            <div key={source} className="mb-space-4">
              <Alert
                kind="warning"
                title={t('sourceFailed', { source: sourceName(source) })}
              >
                {t('sourceFailedHelp')}{' '}
                <UiButton
                  className={control}
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  {t('retry')}
                </UiButton>
              </Alert>
            </div>
          ))}
          {ready && pendingSources.length ? (
            <p className="type-caption text-text-secondary mb-space-4">
              {t('sourceLoading', { source: sourceName(pendingSources[0]) })}
            </p>
          ) : null}
          {delegationsUnavailable ? (
            <p className="type-body-small text-text-secondary mb-space-4">
              {t('delegationsUnavailable')}
            </p>
          ) : null}
          {delegationGap?.state === 'behind' ? (
            <p className="type-body-small text-text-secondary mb-space-4">
              {t('delegationsBehind', { epoch: delegationGap.throughEpoch })}
            </p>
          ) : null}
          {delegationGap?.state === 'partial' ||
          (delegationGap?.state === 'behind' &&
            delegationGap.fromEpoch !== undefined) ? (
            <p className="type-body-small text-text-secondary mb-space-4">
              {t('delegationsPartial', { epoch: delegationGap.fromEpoch })}
            </p>
          ) : null}
          {ready && page.completeness?.budgetBallots === 'unavailable' ? (
            <p className="type-body-small text-text-secondary mb-space-4">
              {t('budgetBallotsUnavailable')}
            </p>
          ) : null}
          {ready && page.completeness?.pollResponses === 'unavailable' ? (
            <p className="type-body-small text-text-secondary mb-space-4">
              {t('pollResponsesUnavailable')}
            </p>
          ) : null}
          {query.isRefetchError && page && (
            <div className="mb-space-4">
              <Alert kind="warning" title={t('listError')}>
                {t('refreshHelp')}{' '}
                <UiButton
                  className={control}
                  onClick={() => void query.refetch()}
                >
                  {t('retry')}
                </UiButton>
              </Alert>
            </div>
          )}
          {endStatus('newer')}
          <div
            ref={newer}
            data-timeline-sentinel="newer"
            aria-hidden="true"
            className="h-px"
          />
          {renderActivity()}
          <div
            ref={older}
            data-timeline-sentinel="older"
            aria-hidden="true"
            className="h-px"
          />
          {endStatus('older')}
          {ready && page?.hasActivity && page.matchingEventCount !== 0 && (
            <>
              <p className="type-caption text-text-secondary py-space-3">
                {t('range', {
                  first,
                  last,
                  minimum: TIMELINE_DEFAULT_MIN_ITEMS,
                })}
              </p>
              {!query.hasNextPage ? (
                <p className="type-body-small border-border-subtle py-space-4 border-t">
                  {startText}
                </p>
              ) : null}
            </>
          )}
          {ready &&
          !automatic &&
          selected.includes('va') &&
          unplacedCount > 0 ? (
            <p className="type-body-small text-text-secondary">
              {t.rich('unplaced', {
                count: unplacedCount,
                link: (chunks) => (
                  <Link inline href={profileTabPath(drepId, 'votes')}>
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          ) : null}
        </div>
        <TimelineSideColumn
          drepId={drepId}
          listRevision={figuresSource?.figuresRevision}
          listEpoch={figuresSource?.chainEpoch}
          visible={hasList}
          automatic={automatic}
        />
      </div>
    </div>
  );
}
