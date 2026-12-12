import {
  TIMELINE_SOURCES,
  type TimelineSource,
} from '../../../backend/src/common/drep-timeline.contract';
import type {
  DRepTimelinePage,
  TimelineApiEntry,
  TimelineApiEpoch,
} from '../../types/drep-timeline';

export type Direction = 'older' | 'newer';
export type SourceResult =
  | { state: 'loaded'; page: DRepTimelinePage; gap?: 'pending' | 'failed' }
  | { state: 'failed' }
  | { state: 'pending' }
  /** Not asked: the source had nothing further in this direction. */
  | { state: 'done' };
export type SourceResults = Record<TimelineSource, SourceResult>;
/** One page of the merged Timeline, and what each source contributed to it. */
export interface MergedTimelinePage extends DRepTimelinePage {
  pendingSources: TimelineSource[];
  failedSources: TimelineSource[];
  /** Sources with more to read beyond this page, by direction. */
  olderSources: TimelineSource[];
  newerSources: TimelineSource[];
}

const bounds = (page: DRepTimelinePage) => {
  const window = [page.firstEpoch, page.lastEpoch].filter(
    (epoch): epoch is number => typeof epoch === 'number',
  );
  const epochs = window.length
    ? window
    : page.epochs.map((epoch) => epoch.epochNo);
  return epochs.length
    ? { oldest: Math.min(...epochs), newest: Math.max(...epochs) }
    : null;
};

/** The epoch a lagging source must still fill to, so both cover one window; null when they match. */
export function gapToFill(
  lagging: DRepTimelinePage,
  leading: DRepTimelinePage,
  direction: Direction,
): number | null {
  const lag = bounds(lagging);
  const lead = bounds(leading);
  if (!lag || !lead) return null;
  if (direction === 'older')
    return lagging.nextCursor !== null && lag.oldest > lead.oldest
      ? lead.oldest
      : null;
  const target = Math.min(lead.newest, lagging.windowEpoch ?? lead.newest);
  return lagging.prevCursor !== null && lag.newest < target ? target : null;
}

/** A gap-fill page joined onto the page it continues, in the load direction. */
export function joinSourcePages(
  page: DRepTimelinePage,
  fill: DRepTimelinePage,
  direction: Direction,
): DRepTimelinePage {
  const epochs = new Map(page.epochs.map((epoch) => [epoch.epochNo, epoch]));
  for (const epoch of fill.epochs)
    if (!epochs.has(epoch.epochNo)) epochs.set(epoch.epochNo, epoch);
  const older = direction === 'older';
  return {
    ...page,
    epochs: [...epochs.values()].toSorted((a, b) =>
      older ? b.epochNo - a.epochNo : a.epochNo - b.epochNo,
    ),
    lastEpoch: fill.lastEpoch,
    emptyEpochs: [...(page.emptyEpochs ?? []), ...(fill.emptyEpochs ?? [])],
    nextCursor: older ? fill.nextCursor : page.nextCursor,
    prevCursor: older ? page.prevCursor : fill.prevCursor,
  };
}

const time = (entry: TimelineApiEntry) => {
  const value = Date.parse(String(entry.timestamp));
  return Number.isFinite(value) ? value : 0;
};
/** Newest first; equal times keep each source's own order (the sort is stable). */
export const newestFirst = (a: TimelineApiEntry, b: TimelineApiEntry) =>
  time(b) - time(a);

/**
 * The sources' pages as one page: every entry in its chronological epoch slot,
 * deduplicated by stable ID. An epoch is reported empty only when every source
 * answered for it; a pending or failed source never reads as an empty history.
 */
export function mergeSourcePages(
  results: SourceResults,
  direction: Direction,
): MergedTimelinePage {
  const loaded = TIMELINE_SOURCES.flatMap((source) => {
    const result = results[source];
    return result.state === 'loaded' ? [{ source, page: result.page }] : [];
  });
  const pendingSources = TIMELINE_SOURCES.filter((source) => {
    const result = results[source];
    return (
      result.state === 'pending' ||
      (result.state === 'loaded' && result.gap === 'pending')
    );
  });
  const failedSources = TIMELINE_SOURCES.filter((source) => {
    const result = results[source];
    return (
      result.state === 'failed' ||
      (result.state === 'loaded' && result.gap === 'failed')
    );
  });
  const chain =
    results.chain.state === 'loaded' ? results.chain.page : undefined;
  const site = results.site.state === 'loaded' ? results.site.page : undefined;
  const groups = new Map<
    number,
    { epoch: TimelineApiEpoch; items: Map<string, TimelineApiEntry> }
  >();
  for (const { page } of loaded)
    for (const epoch of page.epochs) {
      const group = groups.get(epoch.epochNo) ?? {
        epoch,
        items: new Map<string, TimelineApiEntry>(),
      };
      for (const item of epoch.items) group.items.set(item.id, item);
      groups.set(epoch.epochNo, group);
    }
  const complete = pendingSources.length === 0 && failedSources.length === 0;
  const epochs = [...groups.values()]
    .filter(({ items }) => complete || items.size > 0)
    .map(({ epoch, items }) => ({
      ...epoch,
      items: [...items.values()].toSorted(newestFirst),
    }))
    .toSorted((a, b) =>
      direction === 'older' ? b.epochNo - a.epochNo : a.epochNo - b.epochNo,
    );
  const ranges = loaded.flatMap(({ page }) => bounds(page) ?? []);
  const oldest = ranges.length
    ? Math.min(...ranges.map((range) => range.oldest))
    : undefined;
  const newest = ranges.length
    ? Math.max(...ranges.map((range) => range.newest))
    : undefined;
  const more = (cursor: 'nextCursor' | 'prevCursor') =>
    TIMELINE_SOURCES.filter((source) => {
      const result = results[source];
      // A failed source is asked again with the next page, never dropped.
      return (
        failedSources.includes(source) ||
        (result.state === 'loaded' && result.page[cursor] !== null)
      );
    });
  const olderSources = more('nextCursor');
  const newerSources = more('prevCursor');
  const settled = loaded.length > 0 && pendingSources.length === 0;
  const matching = loaded.reduce(
    (sum, { page }) => sum + (page.matchingEventCount ?? 0),
    0,
  );
  const current = Math.max(
    ...loaded.map(({ page }) => page.windowEpoch ?? page.chainEpoch ?? -1),
  );
  return {
    ...(site ?? {}),
    ...(chain ?? {}),
    epochs,
    firstEpoch: direction === 'older' ? newest : oldest,
    lastEpoch: direction === 'older' ? oldest : newest,
    emptyEpochs: complete
      ? epochs
          .filter((epoch) => !epoch.items.length)
          .map((epoch) => epoch.epochNo)
      : [],
    // The record starts at registration; only the chain source knows it.
    registrationEpoch: chain ? chain.registrationEpoch : null,
    recordStartEpoch: chain
      ? chain.recordStartEpoch
      : failedSources.includes('chain')
        ? null
        : site?.recordStartEpoch,
    hasActivity: loaded.some(({ page }) => page.hasActivity === true)
      ? true
      : complete
        ? false
        : undefined,
    // Zero is only a fact once every source answered.
    matchingEventCount: complete || matching > 0 ? matching : undefined,
    nextCursor:
      settled && olderSources.length && oldest !== undefined && oldest > 0
        ? String(oldest - 1)
        : null,
    prevCursor:
      settled && newerSources.length && newest !== undefined && newest < current
        ? String(newest + 1)
        : null,
    updatedAt: chain?.updatedAt ?? null,
    epoch: chain?.epoch ?? null,
    chainEpoch: chain?.chainEpoch ?? null,
    windowEpoch: current >= 0 ? current : undefined,
    figuresRevision: chain?.figuresRevision ?? null,
    completeness: chain?.completeness,
    pendingSources,
    failedSources,
    olderSources,
    newerSources,
  };
}
