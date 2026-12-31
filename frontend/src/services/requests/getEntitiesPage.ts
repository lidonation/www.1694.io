import { urls } from '@/constants/urls';
import { entitiesResponse } from '@/lib/entitiesResponse';
import {
  entityApiQuery,
  entityPageSize,
  type EntityDirectoryState,
  type EntitySort,
  entityDirectorySort,
} from '@/lib/entityDirectory';

/** Ordered by figures the API works out for every match before it can page. */
const figureSorts: readonly EntitySort[] = ['awarded', 'paid', 'last-award'];

/**
 * How long a directory read may take. Ranking by an amount or an award date reads
 * the funds of every matching entity before it can return one page, so on a cold cache
 * (after a deploy, or once the five-minute fund cache expires) it takes longer
 * than name or proposal order, which the database answers alone.
 */
export const entitiesReadTimeoutMs = (state: EntityDirectoryState) =>
  figureSorts.includes(entityDirectorySort(state)) ? 20_000 : 5_000;

export async function getEntitiesPage(
  state: EntityDirectoryState,
  signal?: AbortSignal,
) {
  const query = entityApiQuery(state);
  const pageSize = entityPageSize(state);
  const timeout = AbortSignal.timeout(entitiesReadTimeoutMs(state));
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities${query ? `?${query}` : ''}`,
    {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'application/json' },
      redirect: 'error',
    },
  );
  if (!response.ok) throw new Error('Entity directory unavailable');
  const data = entitiesResponse.parse(await response.json());
  if (
    data.currentPage !== state.page ||
    data.itemsPerPage !== pageSize ||
    data.totalPages !== Math.ceil(data.totalItems / pageSize) ||
    data.totalItems > data.totalEntities ||
    data.data.length !==
      Math.min(
        pageSize,
        Math.max(0, data.totalItems - (state.page - 1) * pageSize),
      )
  )
    throw new Error('Invalid entity pagination');
  return data;
}
