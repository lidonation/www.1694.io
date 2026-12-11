'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  ActivityFigures,
  ActivityItem,
  ActivityPage,
} from '../../types/activity';
import { isPulseFigures } from '@/services/requests/getPulseFigures';
import { getPulse } from '@/services/requests/getPulse';
import { mergePulseEpochs, mergePulseItems, pulseItemKey } from '@/lib/pulse';
import {
  PULSE_POLL_MS,
  type PulseDirection,
  type PulseFilters,
  type PulseOpening,
} from '@/components/pulse/types';
function countUnseen(shown: ActivityItem[], incoming: ActivityItem[]) {
  const keys = new Set(shown.map(pulseItemKey));
  return incoming.filter((item) => !keys.has(pulseItemKey(item))).length;
}
export function usePulseFeed(
  filters: PulseFilters,
  opening: PulseOpening,
  live: boolean,
  preserve: (liveUpdate?: boolean) => void,
  onFigures?: (figures: ActivityFigures) => void,
) {
  const [state, setState] = useState({
    page: opening.page,
    items: opening.page?.items ?? [],
    nextCursor: opening.page?.nextCursor ?? null,
    prevCursor: opening.page?.prevCursor ?? null,
    updatedAt: opening.updatedAt,
    loading: !opening.page,
    error: false,
    olderLoading: false,
    newerLoading: false,
    olderError: false,
    newerError: false,
    failures: 0,
    waiting: 0,
  });
  const figuresRef = useRef(onFigures);
  useLayoutEffect(() => {
    figuresRef.current = onFigures;
  }, [onFigures]);
  const current = useRef(state);
  const liveRef = useRef(live);
  const preserveRef = useRef(preserve);
  useEffect(() => {
    current.current = state;
    liveRef.current = live;
    preserveRef.current = preserve;
  });
  const initialPage = useRef(opening.page);
  const mounted = useRef(false);
  const generation = useRef(0);
  const controllers = useRef(new Set<AbortController>());
  const flights = useRef(new Set<string>());
  const head = useRef(opening.page?.headCursor);
  const pending = useRef<ActivityItem[]>([]);
  const pendingEpochs = useRef<NonNullable<ActivityPage['epochs']>>([]);
  const request = useCallback(
    async (
      kind: 'initial' | 'latest' | 'head' | PulseDirection,
      force = false,
    ) => {
      if (flights.current.has(kind)) return;
      if (
        kind !== 'latest' &&
        (flights.current.has('initial') || flights.current.has('latest'))
      )
        return;
      if (kind === 'latest') {
        generation.current++;
        for (const controller of controllers.current) controller.abort();
        flights.current.clear();
        pending.current = [];
        pendingEpochs.current = [];
      }
      const requestGeneration = generation.current;
      const snapshot = current.current;
      let cursor = snapshot.prevCursor;
      if (kind === 'head') cursor = head.current ?? null;
      if (kind === 'older') cursor = snapshot.nextCursor;
      if (kind !== 'initial' && kind !== 'latest' && !cursor) return;
      if (
        (kind === 'older' || kind === 'newer') &&
        snapshot[`${kind}Error`] &&
        !force
      )
        return;
      flights.current.add(kind);
      const controller = new AbortController();
      controllers.current.add(controller);
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      if (kind === 'initial' || kind === 'latest')
        setState((s) => ({ ...s, loading: true, error: false }));
      if (kind === 'older' || kind === 'newer')
        setState((s) => ({
          ...s,
          [`${kind}Loading`]: true,
          [`${kind}Error`]: false,
        }));
      try {
        const page = await getPulse({
          filters,
          cursor:
            kind === 'initial' || kind === 'latest'
              ? undefined
              : (cursor ?? undefined),
          at: kind === 'initial' ? opening.at : undefined,
          direction: kind === 'newer' ? 'newer' : 'older',
          head: kind === 'head',
          signal: controller.signal,
        });
        if (
          !mounted.current ||
          controller.signal.aborted ||
          generation.current !== requestGeneration
        )
          return;
        if (kind === 'head') {
          if (isPulseFigures(page.figures)) figuresRef.current?.(page.figures);
          head.current = page.headCursor;
          const loaded = new Set(
            [...current.current.items, ...pending.current].map(pulseItemKey),
          );
          pending.current = mergePulseItems(pending.current, [
            ...page.items,
            ...page.updatedGroups.filter((item) =>
              loaded.has(pulseItemKey(item)),
            ),
          ]);
          pendingEpochs.current = mergePulseEpochs(
            pendingEpochs.current,
            page.epochs,
          );
          if (!liveRef.current || current.current.prevCursor) {
            const changed = new Map(
              page.updatedGroups.map((item) => [pulseItemKey(item), item]),
            );
            preserveRef.current();
            const queued = countUnseen(current.current.items, pending.current);
            setState((s) => ({
              ...s,
              failures: 0,
              items: s.items.map(
                (item) => changed.get(pulseItemKey(item)) ?? item,
              ),
              page: s.page
                ? {
                    ...s.page,
                    epochs: mergePulseEpochs(s.page.epochs, page.epochs),
                  }
                : s.page,
              updatedAt: Date.now(),
              waiting: queued + Math.max(0, page.count - page.items.length),
            }));
            return;
          }
          preserveRef.current(true);
          const incoming = pending.current;
          const epochs = pendingEpochs.current;
          pending.current = [];
          pendingEpochs.current = [];
          setState((s) => ({
            ...s,
            items: mergePulseItems(s.items, incoming),
            page: {
              ...page,
              epochs: mergePulseEpochs(s.page?.epochs, epochs),
            },
            updatedAt: Date.now(),
            waiting: Math.max(0, page.count - page.items.length),
            failures: 0,
          }));
        } else {
          if (kind === 'newer') preserveRef.current();
          if (kind === 'initial' || kind === 'latest')
            head.current = page.headCursor;
          setState((s) => ({
            ...s,
            page: {
              ...page,
              epochs: mergePulseEpochs(s.page?.epochs, page.epochs),
            },
            items:
              kind === 'initial' || kind === 'latest'
                ? page.items
                : mergePulseItems(s.items, page.items),
            nextCursor: kind === 'newer' ? s.nextCursor : page.nextCursor,
            prevCursor: kind === 'older' ? s.prevCursor : page.prevCursor,
            updatedAt: Date.now(),
            waiting: kind === 'latest' ? 0 : s.waiting,
            olderError: kind === 'latest' ? false : s.olderError,
            newerError: kind === 'latest' ? false : s.newerError,
            loading: false,
            error: false,
            failures: kind === 'latest' || kind === 'initial' ? 0 : s.failures,
            olderLoading:
              kind === 'older' || kind === 'latest' ? false : s.olderLoading,
            newerLoading:
              kind === 'newer' || kind === 'latest' ? false : s.newerLoading,
          }));
        }
      } catch {
        if (!mounted.current || generation.current !== requestGeneration)
          return;
        if (kind === 'head')
          setState((s) => ({ ...s, failures: s.failures + 1 }));
        else if (kind === 'initial' || kind === 'latest')
          setState((s) => ({ ...s, loading: false, error: true }));
        else
          setState((s) => ({
            ...s,
            [`${kind}Loading`]: false,
            [`${kind}Error`]: true,
          }));
      } finally {
        clearTimeout(timeout);
        controllers.current.delete(controller);
        if (generation.current === requestGeneration)
          flights.current.delete(kind);
      }
    },
    [filters, opening.at],
  );
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    const initialFrame = requestAnimationFrame(() => {
      if (!initialPage.current) void request('initial');
    });
    const activeControllers = controllers.current;
    const activeFlights = flights.current;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden')
        void request(head.current ? 'head' : 'initial');
    }, PULSE_POLL_MS);
    return () => {
      mounted.current = false;
      invalidate();
      cancelAnimationFrame(initialFrame);
      clearInterval(timer);
      for (const controller of activeControllers) controller.abort();
      activeFlights.clear();
    };
  }, [request, invalidate]);
  useEffect(() => {
    if (!live || state.prevCursor || !pending.current.length) return;
    preserveRef.current(true);
    const incoming = pending.current;
    const epochs = pendingEpochs.current;
    pending.current = [];
    pendingEpochs.current = [];
    setState((s) => ({
      ...s,
      items: mergePulseItems(s.items, incoming),
      waiting: Math.max(0, s.waiting - countUnseen(s.items, incoming)),
      updatedAt: Date.now(),
      page: s.page
        ? {
            ...s.page,
            epochs: mergePulseEpochs(s.page.epochs, epochs),
          }
        : s.page,
    }));
  }, [live, state.prevCursor]);
  return { ...state, request };
}
