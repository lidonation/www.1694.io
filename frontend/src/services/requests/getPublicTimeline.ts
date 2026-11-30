import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../../backend/src/common/drep-timeline.contract';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { profileLookupId } from '@/lib/profileRoute';
import {
  TIMELINE_CATEGORIES,
  timelineCategories,
  timelineCursor,
} from '@/lib/timeline';
import type { DRepTimelinePage } from '../../../types/drep-timeline';
import { TIMELINE_CHIP_FILTERS, getAnonymousTimeline } from './getDRepTimeline';

// One budget for the whole opening, however many reads it takes to resolve a
// shared position; past it the page renders unseeded and the browser loads it.
const OPENING_BUDGET_MS = 5000;

export interface TimelineOpening {
  page?: DRepTimelinePage;
  requested?: string;
  resolved?: string;
}
// Anonymous HTML only. Never forward cookies or authorization into this seed.
export async function getPublicTimeline(
  drepId: string,
  category?: string,
  cursor?: string,
): Promise<TimelineOpening> {
  const id = profileLookupId(drepId);
  const requested = timelineCursor(cursor) ?? cursor;
  if (cursor && !timelineCursor(cursor)) return { requested: cursor };
  if (!id) return { requested };
  const chips = isVotingOptionView(id)
    ? (['d'] as const)
    : timelineCategories(category ?? null);
  const deadline = AbortSignal.timeout(OPENING_BUDGET_MS);
  const read = async (
    position: string | undefined,
    direction: 'older' | 'newer' = 'older',
  ) => {
    const params = new URLSearchParams();
    if (chips.length < TIMELINE_CATEGORIES.length)
      for (const chip of chips)
        params.append('filterValues', TIMELINE_CHIP_FILTERS[chip]);
    params.set('minItems', String(TIMELINE_DEFAULT_MIN_ITEMS));
    params.set('loadDirection', direction);
    if (position) params.set('cursor', position);
    const page = await getAnonymousTimeline(id, params, deadline);
    return {
      ...page,
      epochs: page.epochs.map((epoch) => ({
        ...epoch,
        items: epoch.items.filter(
          (item) => item.type !== 'note' || item.visibility === 'everyone',
        ),
      })),
    };
  };
  try {
    let page: DRepTimelinePage;
    try {
      page = await read(requested);
    } catch (error) {
      if (!requested) throw error;
      const latest = await read(undefined);
      if (Number(requested) <= (latest.chainEpoch ?? 0)) throw error;
      page = latest;
    }
    if (!requested) return { page };
    const requestedEpoch = Number(requested);
    let target = page.epochs.find(
      (epoch) => epoch.epochNo === requestedEpoch && epoch.items.length,
    );
    if (
      !target &&
      requestedEpoch <= (page.chainEpoch ?? page.firstEpoch ?? 0)
    ) {
      const newer = await read(requested, 'newer');
      target = newer.epochs
        .filter(
          (epoch) => epoch.items.length && epoch.epochNo >= requestedEpoch,
        )
        .toSorted((a, b) => a.epochNo - b.epochNo)[0];
      if (target) page = await read(String(target.epochNo));
    }
    const resolved =
      target?.epochNo ??
      page.epochs
        .filter((epoch) => epoch.items.length)
        .toSorted((a, b) => b.epochNo - a.epochNo)[0]?.epochNo ??
      page.epochs[0]?.epochNo;
    if (resolved !== undefined && page.epochs[0]?.epochNo !== resolved)
      page = await read(String(resolved));
    return {
      page,
      requested,
      resolved: resolved === undefined ? undefined : String(resolved),
    };
  } catch {
    return { requested };
  }
}
