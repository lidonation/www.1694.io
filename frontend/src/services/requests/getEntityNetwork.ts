import { urls } from '@/constants/urls';
import { entityNetworkResponse } from '@/lib/entityNetwork';

export async function getEntityNetwork(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/network`,
    {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'application/json' },
      redirect: 'error',
    },
  );
  if (!response.ok) throw new Error('Entity network unavailable');
  return entityNetworkResponse.parse(await response.json());
}
