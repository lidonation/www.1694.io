'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useEntityDirectoryUrl } from '@/hooks/useEntityDirectoryUrl';
import { entityDirectoryQuery, onlyReordered } from '@/lib/entityDirectory';
import type { EntitiesPage } from '@/lib/entitiesResponse';
import { getEntitiesPage } from '@/services/requests/getEntitiesPage';
import { EntityDirectory } from './EntityDirectory';

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function EntityDirectoryPage({
  initialData,
  initialQuery,
}: {
  initialData?: EntitiesPage;
  initialQuery: string;
}) {
  const hydrated = useSyncExternalStore(subscribe, clientReady, serverReady);
  const { state, write, dropped } = useEntityDirectoryUrl();
  const query = entityDirectoryQuery(state);
  const isNetwork = state.view === 'network';
  const result = useQuery({
    queryKey: ['entities-directory', query],
    queryFn: ({ signal }) => getEntitiesPage(state, signal),
    enabled: !isNetwork,
    initialData: query === initialQuery ? initialData : undefined,
    // Sorting the table keeps its rows until the new order arrives, so the
    // pressed column header keeps the focus.
    placeholderData: (previous, previousQuery) =>
      previousQuery && onlyReordered(previousQuery.queryKey[1], query)
        ? previous
        : undefined,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const network = useQuery({
    queryKey: ['entities-network'],
    queryFn: async ({ signal }) =>
      (await import('./network/loadNetwork')).loadNetwork(signal),
    enabled: isNetwork,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shown = isNetwork ? network : result;
  const lastPage = Math.max(1, result.data?.totalPages ?? state.page);
  useEffect(() => {
    if (result.data && state.page > lastPage) write({ page: lastPage }, true);
  }, [result.data, state.page, lastPage, write]);
  return (
    <div data-entity-hydrated={hydrated}>
      <EntityDirectory
        state={state}
        data={result.data}
        network={network.data}
        loading={shown.isPending || state.page > lastPage}
        reordering={!isNetwork && result.isPlaceholderData}
        failed={shown.isError}
        onChange={write}
        retry={() => void shown.refetch()}
        dropped={dropped}
      />
    </div>
  );
}
