import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_KINDS,
} from '../../../backend/src/activity/activity.types';
import type { ActivityItem, ActivityPage } from '../../types/activity';
import type { PulseFilters } from '@/components/pulse/types';
import { GOVERNANCE_ACTION_TYPES } from '../../../backend/src/common/drep-votes.types';

export function pulseFilters(
  params: Pick<URLSearchParams, 'get'>,
  enforceVotes = true,
): PulseFilters {
  const filters: PulseFilters = {};
  const categories = params.get('category')?.split(',');
  if (
    categories?.length &&
    categories.every((x) =>
      (ACTIVITY_CATEGORIES as readonly string[]).includes(x),
    )
  )
    filters.category = [...new Set(categories)].sort().join(',');
  const type = params.get('type');
  if (type && (GOVERNANCE_ACTION_TYPES as readonly string[]).includes(type))
    filters.type = type;
  for (const key of ['drep', 'action'] as const) {
    const value = params.get(key);
    if (value && /^[a-zA-Z0-9_#]{1,128}$/.test(value)) filters[key] = value;
  }
  if (enforceVotes && (filters.type || filters.action)) filters.category = 'va';
  return filters;
}
export function pulsePosition(
  value: string | null | undefined,
): string | undefined {
  if (!value || !/^[A-Za-z0-9_-]{1,768}$/.test(value)) return;
  try {
    const decoded = JSON.parse(
      atob(value.replace(/-/g, '+').replace(/_/g, '/')),
    );
    const p = decoded.position;
    if (
      decoded.v === 1 &&
      typeof decoded.scope === 'string' &&
      decoded.scope.length <= 128 &&
      p &&
      /^\d{1,18}$/.test(p.time) &&
      PULSE_KINDS.has(p.kind) &&
      typeof p.id === 'string' &&
      p.id.length > 0 &&
      p.id.length <= 128
    )
      return value;
  } catch {
    return;
  }
}
export const pulseItemKey = (item: ActivityItem) => `${item.kind}:${item.id}`;
export function mergePulseItems(
  current: ActivityItem[],
  incoming: ActivityItem[],
): ActivityItem[] {
  const map = new Map(current.map((item) => [pulseItemKey(item), item]));
  for (const item of incoming) map.set(pulseItemKey(item), item);
  return [...map.values()].sort((a, b) => {
    const timeA = BigInt(a.time),
      timeB = BigInt(b.time);
    if (timeA !== timeB) return timeA > timeB ? -1 : 1;
    if (a.kind !== b.kind) return a.kind > b.kind ? -1 : 1;
    if (a.id === b.id) return 0;
    return a.id > b.id ? -1 : 1;
  });
}
type PulseEpoch = NonNullable<ActivityPage['epochs']>[number];
/** Later summaries for the same epoch replace earlier ones. */
export function mergePulseEpochs(
  current: readonly PulseEpoch[] = [],
  incoming: readonly PulseEpoch[] = [],
): PulseEpoch[] {
  return [
    ...new Map([...current, ...incoming].map((e) => [e.epoch, e])).values(),
  ];
}
const PULSE_KINDS = new Set<string>(ACTIVITY_KINDS);
/** Rows must carry a sortable position before they reach the merge/sort. */
export function isPulseItem(value: unknown): value is ActivityItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.time === 'string' &&
    /^\d{1,30}$/.test(item.time) &&
    typeof item.kind === 'string' &&
    PULSE_KINDS.has(item.kind) &&
    typeof item.id === 'string' &&
    typeof item.cursor === 'string'
  );
}
