import type { NetworkView } from '@/lib/entityNetwork';
import { filterNetwork } from '@/lib/entityNetworkView';
import { getEntityNetwork } from '@/services/requests/getEntityNetwork';
import { EntityNetwork } from './EntityNetwork';
import { NetworkFilters } from './NetworkFilters';

export type LoadedNetwork = {
  view: NetworkView;
  filterNetwork: typeof filterNetwork;
  EntityNetwork: typeof EntityNetwork;
  NetworkFilters: typeof NetworkFilters;
};

/** The reply with the code that shows it. The cards and the table load neither. */
export const loadNetwork = async (
  signal: AbortSignal,
): Promise<LoadedNetwork> => ({
  view: await getEntityNetwork(signal),
  filterNetwork,
  EntityNetwork,
  NetworkFilters,
});
