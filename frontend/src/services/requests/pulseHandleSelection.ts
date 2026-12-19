import { isAxiosError } from 'axios';
import { displayHandleQuery, resolveHandleParam } from '@/lib/handleSearch';
import type { PulseSelection } from '@/components/pulse/filter.types';
import { getHandleResolution } from './getHandleResolution';

/** An explicit `$handle` filters Pulse only when it names a DRep; a wallet's
 * or unknown handle offers no match rather than a guess. */
export async function searchPulseHandle(
  query: string,
  signal?: AbortSignal,
): Promise<PulseSelection[]> {
  try {
    const { drepId } = await getHandleResolution(
      resolveHandleParam(query),
      signal,
    );
    return drepId
      ? [{ kind: 'drep', id: drepId, label: displayHandleQuery(query) }]
      : [];
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return [];
    throw error;
  }
}
