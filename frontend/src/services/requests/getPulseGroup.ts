import type { ActivityItem } from '../../../types/activity';
import { PULSE_GROUP_PAGE_SIZE } from '@/components/pulse/types';
import { isPulseItem } from '@/lib/pulse';
import { fetchActivity } from './activityRequest';

/** A validated small-delegation member: always delegated to a named DRep scope. */
export type PulseGroupMember = ActivityItem & {
  kind: 'delegation';
  drep: NonNullable<ActivityItem['drep']>;
  stakeAddress: string;
  amountAda: string;
};
export interface PulseGroupPage {
  items: PulseGroupMember[];
  nextCursor: string | null;
}

function isGroupMember(item: unknown, drep?: string): item is PulseGroupMember {
  if (!isPulseItem(item)) return false;
  const owner = item.drep;
  return (
    item.kind === 'delegation' &&
    typeof item.stakeAddress === 'string' &&
    typeof item.amountAda === 'string' &&
    /^\d+(\.\d{1,6})?$/.test(item.amountAda) &&
    !!owner &&
    typeof owner.id === 'string' &&
    (owner.name === null || typeof owner.name === 'string') &&
    (!drep || owner.id === drep)
  );
}

export async function getPulseGroup({
  day,
  drep,
  cursor,
  signal,
}: {
  day: string;
  drep?: string;
  cursor?: string | null;
  signal: AbortSignal;
}): Promise<PulseGroupPage> {
  const params = new URLSearchParams({ limit: String(PULSE_GROUP_PAGE_SIZE) });
  if (drep) params.set('drep', drep);
  if (cursor) params.set('cursor', cursor);
  const page = (await fetchActivity(
    `/groups/${encodeURIComponent(day)}`,
    params,
    signal,
    'Delegations unavailable',
  )) as Partial<PulseGroupPage>;
  if (
    !Array.isArray(page.items) ||
    page.items.length > PULSE_GROUP_PAGE_SIZE ||
    !page.items.every((item) => isGroupMember(item, drep)) ||
    !(page.nextCursor === null || typeof page.nextCursor === 'string') ||
    (cursor && page.nextCursor === cursor)
  )
    throw new Error('Invalid delegations');
  return { items: page.items, nextCursor: page.nextCursor };
}
