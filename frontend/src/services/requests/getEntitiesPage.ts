import { urls } from '@/constants/urls';
import { entitiesResponse } from '@/lib/entitiesResponse';
import {
  entityDirectoryQuery,
  entityDirectoryPageSize,
  type EntityDirectoryState,
  entityDirectorySort,
} from '@/lib/entityDirectory';

/**
 * How long a directory read may take. Ranking by amount awarded reads the funds
 * of every matching entity before it can return one page, so on a cold cache
 * (after a deploy, or once the five-minute fund cache expires) it takes longer
 * than name or proposal order, which the database answers alone.
 */
export const entitiesReadTimeoutMs = (state: EntityDirectoryState) =>
  entityDirectorySort(state) === 'awarded' ? 20_000 : 5_000;

export async function getEntitiesPage(
  state: EntityDirectoryState,
  signal?: AbortSignal,
) {
  const query = entityDirectoryQuery(state);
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
    data.totalPages !== Math.ceil(data.totalItems / entityDirectoryPageSize) ||
    data.totalItems > data.totalEntities ||
    data.data.length !==
      Math.min(
        entityDirectoryPageSize,
        Math.max(
          0,
          data.totalItems - (state.page - 1) * entityDirectoryPageSize,
        ),
      )
  )
    throw new Error('Invalid entity pagination');
  return data;
}
