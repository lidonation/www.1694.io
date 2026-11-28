import {
  TIMELINE_DEFAULT_MIN_ITEMS,
  TIMELINE_FILTERS,
  type TimelineFilter,
} from '../../../../backend/src/common/drep-timeline.contract';
import axiosInstance from '../axiosInstance';
import type { DRepTimelinePage } from '../../../types/drep-timeline';

const FILTER_CHIPS: Record<string, TimelineFilter> = {
  va: 'voting_activity',
  d: 'delegation',
  n: 'note',
};
const isTimelineFilter = (value: string): value is TimelineFilter =>
  (TIMELINE_FILTERS as readonly string[]).includes(value);

export interface TimelineRequestOptions {
  cursor?: string;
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
    const filter = FILTER_CHIPS[chip] ?? chip;
    if (isTimelineFilter(filter)) params.append('filterValues', filter);
  }
  const response = await axiosInstance.get<DRepTimelinePage>(
    `/dreps/${idOrVoterId}/activity`,
    { params, signal: options.signal },
  );
  return response.data;
};
