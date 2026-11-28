import { z } from 'zod';
import { urls } from '@/constants/urls';
import { profileLookupId } from '@/lib/profileRoute';
import type { SingleDRep } from '../../../types/api';

export type PublicDRepResult =
  | { status: 'found'; drep: SingleDRep }
  | { status: 'not-found' }
  | { status: 'failed' };

const record = z.object({ view: z.string().nullish() }).passthrough();

/**
 * The public DRep record, read without a session. A failed request is never
 * reported as an unknown DRep: only the API's 404 is.
 */
export async function getPublicDRep(
  drepId: string,
  timeoutMs = 5000,
): Promise<PublicDRepResult> {
  // The same lookup ID as the proxy preflight, so a script credential is
  // never read as a key hash and the two requests cannot disagree.
  const voterId = profileLookupId(drepId);
  if (!voterId) return { status: 'not-found' };
  try {
    const url = new URL(
      `${urls.baseServerUrl.replace(/\/$/, '')}/dreps/${encodeURIComponent(voterId)}/voter`,
    );
    if (!['http:', 'https:'].includes(url.protocol))
      return { status: 'failed' };
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'failed' };
    const result = record.safeParse(await response.json());
    return result.success
      ? { status: 'found', drep: result.data as SingleDRep }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
