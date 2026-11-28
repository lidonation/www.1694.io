import { TIMELINE_DEFAULT_MIN_ITEMS } from '../../../../backend/src/common/drep-timeline.types';
import axiosInstance from '../axiosInstance';
import type { DRepTimelinePage } from '../../../types/drep-timeline';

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
  const aliases: Record<string, string> = {
    va: 'voting_activity',
    d: 'delegation',
    n: 'note',
  };
  for (const filter of options.filterValues?.flatMap((value) =>
    value.split(','),
  ) ?? [])
    params.append('filterValues', aliases[filter] ?? filter);
  const response = await axiosInstance.get<DRepTimelinePage>(
    `/dreps/${idOrVoterId}/activity`,
    { params, signal: options.signal },
  );
  return response.data;
};
