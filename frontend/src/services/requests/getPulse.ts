import type { ActivityPage } from '../../../types/activity';
import { fetchActivity } from './activityRequest';
import {
  PULSE_PAGE_SIZE,
  type PulseDirection,
  type PulseFilters,
  type PulseOpening,
} from '@/components/pulse/types';
import { isPulseItem, pulsePosition } from '@/lib/pulse';

export interface PulseRequest {
  filters?: PulseFilters;
  at?: string;
  cursor?: string;
  direction?: PulseDirection;
  head?: boolean;
  signal?: AbortSignal;
}
export async function getPulse(
  options: PulseRequest = {},
): Promise<ActivityPage> {
  const params = new URLSearchParams({
    limit: String(PULSE_PAGE_SIZE),
    groupSmallDelegations: 'true',
    ...options.filters,
  });
  if (options.at) params.set('at', options.at);
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.direction) params.set('loadDirection', options.direction);
  const page = (await fetchActivity(
    options.head ? '/head' : '',
    params,
    options.signal ?? AbortSignal.timeout(10_000),
    'Activity unavailable',
  )) as ActivityPage;
  if (
    !Array.isArray(page.items) ||
    !Array.isArray(page.updatedGroups) ||
    !page.items.every(isPulseItem) ||
    !page.updatedGroups.every(isPulseItem)
  )
    throw new Error('Invalid activity');
  return page;
}
export async function getPulseOpening(
  filters: PulseFilters,
  requested?: string,
): Promise<PulseOpening> {
  const at = pulsePosition(requested);
  const signal = AbortSignal.timeout(5000);
  try {
    try {
      return {
        page: await getPulse({ filters, at, signal }),
        at,
        updatedAt: Date.now(),
      };
    } catch (error) {
      if (!at || signal.aborted) throw error;
    }
    return { page: await getPulse({ filters, signal }), updatedAt: Date.now() };
  } catch {
    return { at };
  }
}
