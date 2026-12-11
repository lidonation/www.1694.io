import { urls } from '@/constants/urls';

/** Public, uncached activity read: no cookies, no redirects, JSON only. */
export async function fetchActivity(
  path: string,
  params: URLSearchParams,
  signal: AbortSignal,
  failure: string,
): Promise<unknown> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/misc/activity${path}?${params}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal,
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error(failure);
  return response.json();
}
