import {
  TIMELINE_DEFAULT_MIN_ITEMS,
  TIMELINE_FILTERS,
  type TimelineFilter,
} from '../../../../backend/src/common/drep-timeline.contract';
import axiosInstance from '../axiosInstance';
import { urls } from '@/constants/urls';
import { withTimeout } from '@/lib/abortSignal';
import type { TimelineCategory } from '@/lib/timeline';
import type { DRepTimelinePage } from '../../../types/drep-timeline';

/** URL Show chip to the API filter it requests. */
export const TIMELINE_CHIP_FILTERS: Record<TimelineCategory, TimelineFilter> = {
  va: 'voting_activity',
  d: 'delegation',
  n: 'note',
};
const isTimelineFilter = (value: string): value is TimelineFilter =>
  (TIMELINE_FILTERS as readonly string[]).includes(value);

export interface TimelineRequestOptions {
  cursor?: string;
  anonymous?: boolean;
  filterValues?: string[];
  minItems?: number;
  loadDirection?: 'older' | 'newer';
  signal?: AbortSignal;
}
export const getDRepTimeline = async (
  idOrVoterId: string,
  options: TimelineRequestOptions = {},
): Promise<DRepTimelinePage> => {
  const params = new URLSearchParams({
    minItems: String(options.minItems ?? TIMELINE_DEFAULT_MIN_ITEMS),
    loadDirection: options.loadDirection ?? 'older',
  });
  if (options.cursor !== undefined) params.set('cursor', options.cursor);
  // Unknown chips (stale or hand-edited URLs) are dropped: the API rejects them.
  for (const chip of options.filterValues?.flatMap((value) =>
    value.split(','),
  ) ?? []) {
    const filter = TIMELINE_CHIP_FILTERS[chip as TimelineCategory] ?? chip;
    if (isTimelineFilter(filter)) params.append('filterValues', filter);
  }
  if (options.anonymous)
    return getAnonymousTimeline(
      idOrVoterId,
      params,
      withTimeout(30_000, options.signal),
    );
  const response = await axiosInstance.get<DRepTimelinePage>(
    `/dreps/${idOrVoterId}/activity`,
    { params, signal: options.signal },
  );
  return response.data;
};

/**
 * Reads the public Timeline without cookies or authorization, so a pending
 * logout or a same-origin API can never attach the reader's identity.
 */
export async function getAnonymousTimeline(
  idOrVoterId: string,
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<DRepTimelinePage> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/dreps/${encodeURIComponent(idOrVoterId)}/activity?${params}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal,
    },
  );
  if (!response.ok) throw new Error('Timeline unavailable');
  const page = (await response.json()) as DRepTimelinePage;
  if (!Array.isArray(page?.epochs)) throw new Error('Invalid timeline');
  return page;
}
