'use client';
import { TimelineSkeleton } from '@/components/ui/ShapedLoader';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@ui-sdk/react/button';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsiblePanel,
} from '@ui-sdk/react/collapsible';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Link } from '@/components/ui/Link';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { LiveIndicator } from '@/components/ui/LiveIndicator';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { TimelineEpochGroup } from '@/components/timeline/TimelineEpochGroup';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import { useIsClient } from '@/hooks/useIsClient';
import { useEndlessPaging } from '@/hooks/useEndlessPaging';
import { usePulseFeed } from '@/hooks/usePulseFeed';
import { homeTimelineEntry } from '@/lib/homeActivity';
import { pulseFilters, pulseItemKey } from '@/lib/pulse';
import type { ActivityItem } from '../../../types/activity';
import {
  PULSE_MOUNTED_LIMIT,
  type PulseFilters,
  type PulseOpening,
} from './types';
import { PulseFigures } from './PulseFigures';
import { usePulseFigures } from '@/hooks/usePulseFigures';
import { BackToTop } from '@/components/ui/BackToTop';
import { useStickyAside } from '@/hooks/useStickyAside';
import { PulseEntry } from './PulseEntry';
import { PulseFiltersControls } from './PulseFiltersControls';
import type { PulseSelection } from './filter.types';
import { resolvePulseFilters } from '@/services/requests/pulseSelections';
import './pulse.css';
import { prefersReducedMotion } from '@/lib/motion';
const control = cx(
  'type-label min-h-11 cursor-pointer rounded-pill px-space-3',
  outlinedControl,
  focusRing,
);
/** Record the reading position in the address without adding history. */
function replaceAt(cursor: string | undefined) {
  const url = new URL(window.location.href);
  if (cursor) url.searchParams.set('at', cursor);
  else url.searchParams.delete('at');
  if (url.href !== window.location.href)
    window.history.replaceState(window.history.state, '', url);
}
function Reading({ disclosure = false }: { disclosure?: boolean }) {
  const t = useTranslations('pulse');
  const body = (
    <div className="type-body-small text-text-secondary gap-space-3 flex flex-col">
      <p>
        {t('readingChain')} {t('readingDonations')} {t('readingTreasury')}{' '}
        {t('readingBeforeGovernance')}
      </p>
      <p>{t('readingGroups')}</p>
      <p>{t('readingLive')}</p>
    </div>
  );
  return disclosure ? (
    <Collapsible>
      <h2>
        <CollapsibleTrigger
          className={cx(
            'type-label flex min-h-11 w-full items-center justify-between',
            focusRing,
          )}
        >
          {t('reading')}
          <span aria-hidden="true">⌄</span>
        </CollapsibleTrigger>
      </h2>
      <CollapsiblePanel>{body}</CollapsiblePanel>
    </Collapsible>
  ) : (
    <>
      <h2 className="type-title-sm mb-space-3">{t('reading')}</h2>
      {body}
    </>
  );
}
export function PulseFeed({
  opening = {},
  filters: initialFilters = {},
  selections: initialSelections = [],
}: {
  opening?: PulseOpening;
  filters?: PulseFilters;
  selections?: PulseSelection[];
}) {
  const params = useSearchParams();
  const [paused, setPaused] = useState(false);
  const figures = usePulseFigures(paused);
  const rawKey = JSON.stringify(pulseFilters(params, false));
  const t = useTranslations('pulse');
  const [resolved, setResolved] = useState({
    filters: initialFilters,
    selections: initialSelections,
  });
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState({ text: '', sequence: 0 });
  const announce = useCallback(
    (text: string) =>
      setNotice((current) => ({ text, sequence: current.sequence + 1 })),
    [],
  );
  const [seedAvailable, setSeedAvailable] = useState(true);
  const [revision, setRevision] = useState(0);
  const key = `${JSON.stringify(resolved.filters)}:${revision}`;
  const focus = useRef<string | undefined>(undefined);
  const changed = useRef(false);
  const localKey = useRef(rawKey);
  useEffect(() => {
    if (rawKey === localKey.current) return;
    const controller = new AbortController();
    const input = JSON.parse(rawKey) as PulseFilters;
    resolvePulseFilters(input, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          localKey.current = rawKey;
          setResolved((current) => {
            if (
              JSON.stringify(current.filters) === JSON.stringify(result.filters)
            )
              return current;
            return result;
          });
          setSeedAvailable(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) announce(t('searchError'));
      });
    return () => controller.abort();
  }, [rawKey, announce, t]);
  useLayoutEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    document
      .querySelector<HTMLElement>('.pulse-page')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const selector =
      !focus.current || focus.current === 'first'
        ? '[data-pulse-filters] button[aria-pressed]'
        : `[data-filter-focus="${focus.current}"]`;
    document
      .querySelector<HTMLElement>(selector)
      ?.focus({ preventScroll: true });
  }, [key]);
  const change = useCallback(
    (next: PulseFilters, selections: PulseSelection[], focusFirst = false) => {
      const active = document.activeElement as HTMLElement | null;
      focus.current = focusFirst
        ? 'first'
        : active?.closest<HTMLElement>('[data-filter-focus]')?.dataset
            .filterFocus;
      changed.current = true;
      setSeedAvailable(false);
      const url = new URL(window.location.href);
      for (const name of ['category', 'type', 'drep', 'action', 'at'])
        url.searchParams.delete(name);
      for (const [name, value] of Object.entries(next))
        if (value) url.searchParams.set(name, value);
      const normalized = pulseFilters(url.searchParams);
      localKey.current = JSON.stringify(pulseFilters(url.searchParams, false));
      setRevision((value) => value + 1);
      window.history.replaceState(null, '', url);
      setResolved({ filters: normalized, selections });
      announce(t('filtersChanged'));
    },
    [announce, t],
  );
  const clear = useCallback(() => change({}, [], true), [change]);
  return (
    <>
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        <span key={notice.sequence}>{notice.text}</span>
      </p>
      <PulseSession
        key={key}
        figures={figures}
        paused={paused}
        setPaused={setPaused}
        filters={resolved.filters}
        opening={seedAvailable ? opening : {}}
        clearFilters={clear}
        announce={announce}
        controls={
          <PulseFiltersControls
            filters={resolved.filters}
            selections={resolved.selections}
            expanded={expanded}
            onExpandedChange={setExpanded}
            onChange={change}
            announce={announce}
          />
        }
      />
    </>
  );
}
function scrollToNewest(feed: HTMLDivElement | null) {
  feed?.querySelector('[data-pulse-cursor]')?.scrollIntoView({
    block: 'start',
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  });
}
function PulseSession({
  opening,
  filters,
  figures,
  paused,
  setPaused,
  controls,
  clearFilters,
  announce,
}: {
  opening: PulseOpening;
  filters: PulseFilters;
  figures: ReturnType<typeof usePulseFigures>;
  paused: boolean;
  setPaused: React.Dispatch<React.SetStateAction<boolean>>;
  controls: ReactNode;
  clearFilters: () => void;
  announce: (text: string) => void;
}) {
  const t = useTranslations('pulse');
  const shell = useTranslations('shell');
  const hydrated = useIsClient();
  const root = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const older = useRef<HTMLDivElement>(null);
  const newer = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [atTop, setAtTop] = useState(!opening.at);
  const [visibleIndex, setVisibleIndex] = useState(0);
  const [jump, setJump] = useState<{ cursor: string }>();
  const [barHeight, setBarHeight] = useState(56);
  const side = useStickyAside(true, barHeight);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (announcement) announce(announcement);
  }, [announcement, announce]);
  const [now, setNow] = useState(opening.updatedAt ?? 0);
  const anchor = useRef<{
    element?: Element;
    top: number;
    liveUpdate: boolean;
  } | null>(null);
  const preserve = useCallback(
    (liveUpdate = false) => {
      const element = [
        ...(feed.current?.querySelectorAll('[data-pulse-cursor]') ?? []),
      ].find((el) => el.getBoundingClientRect().bottom > barHeight + 64);
      anchor.current = {
        element,
        top: element?.getBoundingClientRect().top ?? 0,
        liveUpdate,
      };
    },
    [barHeight],
  );
  const s = usePulseFeed(
    filters,
    opening,
    atTop && !paused,
    preserve,
    figures.receive,
  );
  const { request } = s;
  const { figures: currentFigures, refresh: refreshFigures } = figures;
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused) {
      void request('head');
      if (!currentFigures) void refreshFigures();
    }
    wasPaused.current = paused;
  }, [paused, request, currentFigures, refreshFigures]);
  useEffect(() => {
    if (s.waiting) announce(t('newEvents', { count: s.waiting }));
  }, [s.waiting, announce, t]);

  const opened = useRef(false);
  const lastEpoch = useRef(s.page?.chainEpoch);
  const previousHead = useRef(opening.page?.items[0]);
  const [latestRevision, setLatestRevision] = useState(0);
  const scrolledRevision = useRef(0);
  const [fresh, setFresh] = useState<string[]>([]);
  const stale =
    s.failures >= 3 || (!!s.updatedAt && now - s.updatedAt > 60_000);
  let liveState = 'live';
  if (!atTop || s.prevCursor) liveState = 'holding';
  if (s.failures) liveState = 'reconnecting';
  if (s.failures >= 3 || s.error) liveState = 'unavailable';
  if (paused) liveState = 'paused';
  const stateShape: Record<string, string> = {
    paused: 'Ⅱ',
    holding: '◇',
    reconnecting: '△',
    unavailable: '△',
  };
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    if (!bar.current) return;
    const measure = () =>
      setBarHeight(bar.current!.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    const oldHead = previousHead.current;
    previousHead.current = s.items[0];
    const prependCount = oldHead
      ? s.items.findIndex(
          (item) => pulseItemKey(item) === pulseItemKey(oldHead),
        )
      : s.items.length;
    const arriving = saved?.liveUpdate && atTop && !paused && prependCount > 0;
    // While the live bar is pinned, correct for the insertion before paint so
    // smooth scrolling starts from the same visible row, not a shifted layout.
    if (
      saved?.element?.isConnected &&
      (!arriving || (bar.current?.getBoundingClientRect().top ?? 0) <= 0)
    ) {
      const delta = saved.element.getBoundingClientRect().top - saved.top;
      if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    }
    if (!arriving) return;
    setFresh(s.items.slice(0, prependCount).map(pulseItemKey));
    scrollToNewest(feed.current);
    const epoch = s.page?.chainEpoch;
    if (epoch != null && lastEpoch.current != null && epoch > lastEpoch.current)
      setAnnouncement(t('epochBegan', { epoch }));
    else setAnnouncement(t('newEvents', { count: prependCount }));
    lastEpoch.current = epoch;
  }, [s.items, s.page?.chainEpoch, atTop, paused, t]);
  useEffect(() => {
    if (!fresh.length) return;
    const timer = window.setTimeout(() => setFresh([]), 2000);
    return () => clearTimeout(timer);
  }, [fresh]);
  useLayoutEffect(() => {
    if (latestRevision === scrolledRevision.current) return;
    scrolledRevision.current = latestRevision;
    if (s.error) return;
    scrollToNewest(feed.current);
    title.current?.focus({ preventScroll: true });
  }, [latestRevision, s.error]);
  useLayoutEffect(() => {
    if (paused && document.activeElement?.tagName === 'FOOTER')
      document.activeElement.scrollIntoView({
        block: 'start',
        behavior: 'instant',
      });
  }, [paused, s.items]);
  useLayoutEffect(() => {
    if (!s.items.length || opened.current || !opening.at) return;
    const entry =
      [
        ...(feed.current?.querySelectorAll<HTMLElement>(
          '[data-pulse-cursor]',
        ) ?? []),
      ].find((el) => el.dataset.pulseCursor === opening.at) ??
      feed.current?.querySelector<HTMLElement>('[data-pulse-cursor]');
    const article = entry?.querySelector<HTMLElement>('[data-entry-id]');
    if (!article) return;
    article.scrollIntoView({ block: 'start', behavior: 'instant' });
    article.focus({ preventScroll: true });
    opened.current = true;
  }, [s.items, opening.at, barHeight]);
  useLayoutEffect(() => {
    if (!jump) return;
    const wrapper = [
      ...(feed.current?.querySelectorAll<HTMLElement>('[data-pulse-cursor]') ??
        []),
    ].find((el) => el.dataset.pulseCursor === jump.cursor);
    const article = wrapper?.querySelector<HTMLElement>('[data-entry-id]');
    if (article) {
      article.scrollIntoView({ block: 'start', behavior: 'instant' });
      article.focus({ preventScroll: true });
      replaceAt(jump.cursor);
    }
  }, [jump]);
  useEffect(() => {
    if (!s.items.length || typeof IntersectionObserver === 'undefined') return;
    const update = () => {
      const elements = [
        ...(feed.current?.querySelectorAll<HTMLElement>(
          '[data-pulse-cursor]',
        ) ?? []),
      ];
      const first = elements[0];
      const firstVisible = elements.find(
        (el) =>
          el.getBoundingClientRect().bottom > barHeight + 64 &&
          el.getBoundingClientRect().top < innerHeight,
      );
      if (first) setAtTop(first.getBoundingClientRect().top >= barHeight + 64);
      if (!firstVisible) return;
      setVisibleIndex(Number(firstVisible.dataset.pulseIndex));
      replaceAt(
        firstVisible === first &&
          !s.prevCursor &&
          first.getBoundingClientRect().top >= barHeight + 64
          ? undefined
          : firstVisible.dataset.pulseCursor,
      );
    };
    const observer = new IntersectionObserver(update, {
      rootMargin: `-${barHeight + 64}px 0px 0px`,
      threshold: [0, 1],
    });
    feed.current
      ?.querySelectorAll('[data-pulse-cursor]')
      .forEach((el) => observer.observe(el));
    update();
    return () => observer.disconnect();
  }, [s.items, s.prevCursor, barHeight]);
  const load = useCallback(
    (direction: 'older' | 'newer') => {
      if (!paused) void request(direction);
    },
    [paused, request],
  );
  useEndlessPaging({
    older,
    newer,
    olderEnabled:
      !paused &&
      !s.loading &&
      !!s.nextCursor &&
      !s.olderLoading &&
      !s.olderError,
    newerEnabled:
      !paused &&
      !s.loading &&
      !!s.prevCursor &&
      !s.newerLoading &&
      !s.newerError,
    load,
  });
  const groups = new Map<number | null, ActivityItem[]>();
  const firstIndexes = new Map<number | null, number>();
  s.items.forEach((item, index) => {
    const group = groups.get(item.epoch);
    if (group) group.push(item);
    else {
      groups.set(item.epoch, [item]);
      firstIndexes.set(item.epoch, index);
    }
  });
  const freshKeys = new Set(fresh);
  const epochs = [...groups.keys()].sort((a, b) => (b ?? -1) - (a ?? -1));
  const summary = new Map(s.page?.epochs?.map((e) => [e.epoch, e]));
  const start = Math.max(0, visibleIndex - PULSE_MOUNTED_LIMIT / 2);
  const filtered = Object.keys(filters).length > 0;
  const latest = async () => {
    await request('latest', true);
    setPaused(false);
    setLatestRevision((revision) => revision + 1);
  };
  const skip = () => {
    setPaused(true);
    const footer = document.querySelector<HTMLElement>('footer');
    if (footer) {
      footer.tabIndex = -1;
      footer.scrollIntoView({ block: 'start', behavior: 'instant' });
      footer.focus({ preventScroll: true });
    }
  };
  const renderEdgeContent = (direction: 'older' | 'newer') => {
    if (s[`${direction}Loading`])
      return t(direction === 'older' ? 'loadingOlder' : 'loadingNewer');
    if (s[`${direction}Error`])
      return (
        <>
          <span>
            {t(direction === 'older' ? 'failedOlder' : 'failedNewer')}
          </span>{' '}
          <Button
            className={control}
            onClick={() => s.request(direction, true)}
          >
            {t('retry')}
          </Button>
        </>
      );
    const cursor = direction === 'older' ? s.nextCursor : s.prevCursor;
    if (cursor)
      return (
        <Button className={control} onClick={() => s.request(direction, true)}>
          {t(direction === 'older' ? 'loadOlder' : 'loadNewer')}
        </Button>
      );
    if (direction === 'older' && s.items.length)
      return <p>{t(filtered ? 'filteredStart' : 'startRecord')}</p>;
    return null;
  };
  const edge = (direction: 'older' | 'newer') => (
    <div
      className="pulse-edge type-body-small"
      aria-busy={s[`${direction}Loading`] || undefined}
    >
      {renderEdgeContent(direction)}
    </div>
  );
  const retryOpening = () =>
    s.request(s.items.length ? 'latest' : 'initial', true);
  const waiting = (
    <Button
      className={cx(control, 'bg-surface-raised pulse-waiting')}
      onClick={latest}
    >
      {s.waiting ? t('waiting', { count: s.waiting }) : t('backLatest')}
    </Button>
  );
  return (
    <div
      ref={root}
      className="pulse-page pt-space-6 pb-space-9"
      style={{ '--pulse-bar-height': `${barHeight}px` } as CSSProperties}
      data-pulse-hydrated={hydrated ? 'true' : undefined}
      onFocusCapture={(e) => {
        const target = e.target as HTMLElement;
        if (
          target.closest('[data-entry-id]') &&
          target.getBoundingClientRect().top < barHeight + 64
        )
          target.scrollIntoView({ block: 'start', behavior: 'instant' });
      }}
    >
      <BreadcrumbRow
        notices={
          <p className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center">
            {t('source')} <NetworkLabel network={CONFIGURED_NETWORK} />
            {s.updatedAt ? (
              <>
                <span>{t('updated')}</span>
                <TimeOfDay value={new Date(s.updatedAt).toISOString()} />
                <span>{t('latency')}</span>
              </>
            ) : null}
          </p>
        }
      >
        <Breadcrumbs
          items={[
            { label: shell('home'), href: '/' },
            { label: shell('pulse') },
          ]}
        />
      </BreadcrumbRow>
      <header className="mt-space-5 mb-space-4">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body-large text-text-secondary mt-space-3">
          {t('description')}
        </p>
      </header>
      {controls}
      <div
        ref={bar}
        className="pulse-bar border-border-subtle bg-surface-page gap-space-4 py-space-2 sticky top-0 z-30 flex flex-wrap items-center border-b"
      >
        <p className="type-label gap-space-2 flex min-h-11 items-center">
          {liveState === 'live' ? (
            <LiveIndicator>{t('live')}</LiveIndicator>
          ) : (
            <>
              <span aria-hidden="true">{stateShape[liveState]}</span>
              {t(liveState)}
            </>
          )}
        </p>
        {liveState !== 'live' ? (
          <p className="type-body-small text-text-secondary hidden md:block">
            {t(`${liveState}Body`)}
          </p>
        ) : null}
        <Button className={control} onClick={() => setPaused((p) => !p)}>
          {t(paused ? 'resume' : 'pause')}
        </Button>
        {s.failures >= 3 || s.error || figures.error ? (
          <Button
            className={control}
            onClick={() => {
              void figures.refresh();
              if (s.error) retryOpening();
              else void s.request('head', true);
            }}
          >
            {t('refresh')}
          </Button>
        ) : null}
        <div className="ms-auto hidden md:block">
          {s.waiting || s.prevCursor ? waiting : null}
        </div>
        <Button
          className={cx(
            'pulse-skip type-label ms-auto min-h-11 cursor-pointer underline',
            focusRing,
          )}
          onClick={skip}
        >
          {t('skip')}
        </Button>
      </div>
      <div className="mt-space-4 gap-space-6 grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_18.75rem]">
        <aside
          ref={side}
          className="pulse-side min-w-0 lg:col-start-2 lg:row-start-1"
        >
          <PulseFigures
            {...figures}
            stale={
              !!figures.figures &&
              (stale ||
                (!!figures.updatedAt && now - figures.updatedAt > 60_000) ||
                (!!figures.figures?.sourceUpdatedAt &&
                  now - Date.parse(figures.figures.sourceUpdatedAt) > 60_000))
            }
          />
          <div className="border-border-subtle bg-surface-raised rounded-large mt-space-4 p-space-4 border">
            <div className="lg:hidden">
              <Reading disclosure />
            </div>
            <div className="hidden lg:block">
              <Reading />
            </div>
          </div>
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <h2 ref={title} tabIndex={-1} className="sr-only">
            {t('activity')}
          </h2>
          {stale ? (
            <p className="type-body-small text-status-warning mb-space-3">
              {t('stale')}{' '}
              {s.updatedAt ? (
                <DateValue value={new Date(s.updatedAt).toISOString()} />
              ) : null}{' '}
              {s.updatedAt ? (
                <TimeOfDay value={new Date(s.updatedAt).toISOString()} />
              ) : null}
            </p>
          ) : null}
          {s.page?.relocated ? (
            <p className="type-body-small bg-surface-sunken mb-space-3 p-space-3">
              {t('relocated')}
            </p>
          ) : null}
          {s.loading && !s.items.length ? (
            <TimelineSkeleton label={t('loading')} />
          ) : null}
          {s.error ? (
            <div className="bg-surface-sunken rounded-large p-space-5">
              <h3 className="type-title-sm">{t('error')}</h3>
              <p className="type-body-small my-space-3">{t('errorBody')}</p>
              <Button className={control} onClick={retryOpening}>
                {t('retry')}
              </Button>
            </div>
          ) : null}
          {!s.loading && !s.error && !s.items.length ? (
            <div className="bg-surface-sunken rounded-large p-space-5">
              <h3 className="type-title-sm">
                {t(filtered ? 'noMatches' : 'empty')}
              </h3>
              <p className="type-body-small my-space-3">
                {t(filtered ? 'noMatchesBody' : 'emptyBody')}
              </p>
              {filtered ? (
                <Button className={control} onClick={clearFilters}>
                  {t('clearFilters')}
                </Button>
              ) : null}
            </div>
          ) : null}
          <div ref={newer} className="h-px" />
          {edge('newer')}
          <div className="pulse-mobile-waiting md:hidden">
            {s.waiting || s.prevCursor ? waiting : null}
          </div>
          <div
            ref={feed}
            tabIndex={-1}
            data-content-reveal={s.items.length ? '' : undefined}
            className="min-w-0 outline-none"
          >
            <BackToTop list={feed} inset={barHeight} />
            {epochs.map((epoch, i) => {
              const items = groups.get(epoch)!;
              const meta = epoch === null ? undefined : summary.get(epoch);
              const firstIndex = firstIndexes.get(epoch)!;
              const next = epochs[i + 1];
              const url = new URLSearchParams({ ...filters });
              url.set('at', items[0].cursor);
              return (
                <div key={epoch ?? 'unknown'}>
                  <TimelineEpochGroup
                    epoch={{
                      epochNo: epoch,
                      items: items.map(homeTimelineEntry),
                      startTime: meta?.start,
                      endTime: meta?.end,
                    }}
                    chainEpoch={stale ? null : s.page?.chainEpoch}
                    eventCount={meta?.count ?? items.length}
                    headingHref={`/cardano-governance-pulse?${url}`}
                    onHeadingClick={(event) => {
                      if (
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      setVisibleIndex(firstIndex);
                      setJump({ cursor: items[0].cursor });
                    }}
                    feed
                  >
                    {items.map((item, j) => (
                      <PulseEntry
                        key={pulseItemKey(item)}
                        item={item}
                        drepFilter={filters.drep}
                        index={firstIndex + j}
                        position={i === 0 && s.prevCursor ? undefined : j + 1}
                        count={meta?.count ?? items.length}
                        active={
                          firstIndex + j >= start &&
                          firstIndex + j < start + PULSE_MOUNTED_LIMIT
                        }
                        fresh={freshKeys.has(pulseItemKey(item))}
                      />
                    ))}
                  </TimelineEpochGroup>
                  {epoch !== null && next != null && epoch - next > 1 ? (
                    <p className="type-body-small text-text-secondary border-border-subtle py-space-4 border-y">
                      {t(filtered ? 'gapFiltered' : 'gap', {
                        first: next + 1,
                        last: epoch - 1,
                        count: epoch - next - 1,
                      })}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
          {edge('older')}
          <div ref={older} className="h-px" />
        </div>
      </div>
    </div>
  );
}
