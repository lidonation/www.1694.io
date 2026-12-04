import type { ActivityGroupPage } from '../../../../backend/src/activity/activity.types';
import { urls } from '@/constants/urls';
import { isPulseItem } from '@/lib/pulse';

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
}): Promise<ActivityGroupPage> {
  const params = new URLSearchParams({ limit: '10' });
  if (drep) params.set('drep', drep);
  if (cursor) params.set('cursor', cursor);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/misc/activity/groups/${encodeURIComponent(day)}?${params}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal,
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error('Delegations unavailable');
  const page = (await response.json()) as ActivityGroupPage;
  if (
    !Array.isArray(page.items) ||
    page.items.length > 10 ||
    !page.items.every(
      (item) =>
        isPulseItem(item) &&
        item.kind === 'delegation' &&
        typeof item.stakeAddress === 'string' &&
        typeof item.amountAda === 'string' &&
        /^\d+(\.\d{1,6})?$/.test(item.amountAda) &&
        item.drep &&
        typeof item.drep.id === 'string' &&
        (item.drep.name === null || typeof item.drep.name === 'string') &&
        (!drep || item.drep.id === drep),
    ) ||
    !(page.nextCursor === null || typeof page.nextCursor === 'string') ||
    (cursor && page.nextCursor === cursor)
  )
    throw new Error('Invalid delegations');
  return page;
}
