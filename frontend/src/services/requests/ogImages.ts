import { z } from 'zod';
import { urls } from '@/constants/urls';
import type { Locale } from '@/constants/locales';
import type { OgImageType } from '@/lib/ogImage';

/** Page metadata must not wait on the image: the fallback card is fine. */
const OG_HASH_TIMEOUT_MS = 2_000;
const latest = z.object({ hash: z.string().regex(/^[0-9a-f]{16,64}$/) });

/**
 * The stored image hash for one object in the page's language, or its English
 * hash until that one is rendered (`GET /og/:type/:id`, #792); null
 * when nothing is rendered yet or the backend does not answer in time.
 */
export async function getOgImageHash(
  type: OgImageType,
  id: string,
  locale: Locale,
): Promise<string | null> {
  try {
    const base = urls.baseServerUrl.replace(/\/$/, '');
    if (!base) return null;
    const url = new URL(`${base}/og/${type}/${encodeURIComponent(id)}`);
    url.searchParams.set('locale', locale);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(OG_HASH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = latest.safeParse(await response.json());
    return parsed.success ? parsed.data.hash : null;
  } catch {
    return null;
  }
}
