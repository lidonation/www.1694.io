import { urls } from '@/constants/urls';
import { entitiesResponse } from '@/lib/entitiesResponse';
import {
  entityDirectoryQuery,
  entityDirectoryPageSize,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';

export async function getEntitiesPage(
  state: EntityDirectoryState,
  signal?: AbortSignal,
) {
  const query = entityDirectoryQuery(state);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities${query ? `?${query}` : ''}`,
    {
      cache: 'no-store',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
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
