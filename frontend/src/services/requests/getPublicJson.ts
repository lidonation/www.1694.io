import type { ZodType } from 'zod';
import { urls } from '@/constants/urls';

/**
 * Anonymous, bounded server-side fetch of a public API path: five-second
 * bound, no forwarded credentials, no redirects, no shared cache. Throws on a
 * non-HTTP base URL or a network failure.
 */
export async function fetchPublic(
  path: string,
  params: Record<string, string> = {},
  timeoutMs = 5000,
): Promise<Response> {
  const url = new URL(`${urls.baseServerUrl.replace(/\/$/, '')}/${path}`);
  if (!['http:', 'https:'].includes(url.protocol))
    throw new Error('Unsupported API protocol');
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);
  return fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
    redirect: 'error',
  });
}

/**
 * Anonymous server-side read of a public API path: five-second default bound, no
 * forwarded credentials, no redirects, no shared cache. Only fields the schema
 * allowlists survive; any failure is `undefined`, never an empty success.
 */
export async function getPublicJson<T>(
  path: string,
  schema: ZodType,
  params: Record<string, string> = {},
  timeoutMs?: number,
): Promise<T | undefined> {
  try {
    const response = await fetchPublic(path, params, timeoutMs);
    if (!response.ok) return undefined;
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? (parsed.data as T) : undefined;
  } catch {
    return undefined;
  }
}
