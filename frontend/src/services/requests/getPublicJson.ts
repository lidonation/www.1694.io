import type { ZodType } from 'zod';
import { urls } from '@/constants/urls';

/**
 * Anonymous server-side read of a public API path: five-second bound, no
 * forwarded credentials, no redirects, no shared cache. Only fields the schema
 * allowlists survive; any failure is `undefined`, never an empty success.
 */
export async function getPublicJson<T>(
  path: string,
  schema: ZodType,
  params: Record<string, string> = {},
): Promise<T | undefined> {
  try {
    const url = new URL(`${urls.baseServerUrl.replace(/\/$/, '')}/${path}`);
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    for (const [key, value] of Object.entries(params))
      url.searchParams.set(key, value);
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (!response.ok) return undefined;
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? (parsed.data as T) : undefined;
  } catch {
    return undefined;
  }
}
