'use client';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { TimelineApiEntry } from '../../types/drep-timeline';

export type TimelineArrival = 'chain' | 'site';

/**
 * Which entries just landed, and from which source. The first entries a view
 * shows, and everything already shown, stay still: a refetch, a retry or a
 * filter change (`resetKey`) never replays motion. Chain entries arrive from
 * the right, 1694.io entries from the left; reduced motion is handled in CSS.
 */
export function useTimelineArrivals(
  entries: readonly TimelineApiEntry[],
  resetKey: string,
): ReadonlyMap<string, TimelineArrival> {
  const ids = entries.map((entry) => entry.id).join('\n');
  const [tracked, setTracked] = useState<{
    key: string;
    ids: string;
    /** Everything shown so far; null until the view first has entries. */
    seen: ReadonlySet<string> | null;
    arrived: ReadonlyMap<string, TimelineArrival>;
  }>({ key: resetKey, ids: '', seen: null, arrived: new Map() });
  if (tracked.key !== resetKey || tracked.ids !== ids) {
    const reset = tracked.key !== resetKey;
    const seen = reset ? null : tracked.seen;
    const arrived = new Map(reset ? [] : tracked.arrived);
    if (seen)
      for (const entry of entries)
        if (!seen.has(entry.id) && !arrived.has(entry.id))
          arrived.set(entry.id, entry.origin === 'chain' ? 'chain' : 'site');
    setTracked({
      key: resetKey,
      ids,
      seen: entries.length
        ? new Set([...(seen ?? []), ...entries.map((entry) => entry.id)])
        : seen,
      arrived,
    });
  }
  return tracked.arrived;
}

/**
 * Keeps the entry the reader is looking at in place when entries land above
 * it. The page opts out of browser scroll anchoring, so this is explicit.
 */
export function useArrivalAnchor(
  feed: RefObject<HTMLElement | null>,
  revision: string,
) {
  const anchor = useRef<{ element: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    const saved = anchor.current;
    if (saved?.element.isConnected) {
      const moved = saved.element.getBoundingClientRect().top - saved.top;
      if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
    }
    const record = () => {
      const element = [
        ...(feed.current?.querySelectorAll('[data-entry-id]') ?? []),
      ].find((node) => node.getBoundingClientRect().bottom > 0);
      // Only an entry below the top of the page needs holding.
      anchor.current =
        element && window.scrollY > 0
          ? { element, top: element.getBoundingClientRect().top }
          : null;
    };
    record();
    window.addEventListener('scroll', record, { passive: true });
    return () => window.removeEventListener('scroll', record);
  }, [feed, revision]);
}
