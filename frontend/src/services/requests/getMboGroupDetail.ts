import { cache } from 'react';
import { isMboSlug } from '@/lib/mboRoutes';
import {
  mboGroupDetailSchema,
  type MboGroupDetailResult,
} from '@/lib/mboGroupDetail';
import { fetchPublic } from './getPublicJson';

/**
 * Anonymous public read of one group and its selected cycle. An unknown slug is
 * the API's 404, never another group; any other failure is `failed`, never an
 * empty record.
 */
export async function getMboGroupDetail(
  slug: string,
  cycle?: string,
): Promise<MboGroupDetailResult> {
  if (!isMboSlug(slug)) return { status: 'not-found' };
  try {
    // Only a well-formed cycle is asked for; the page corrects anything else.
    const response = await fetchPublic(
      `funding-groups/${slug}`,
      cycle && isMboSlug(cycle) ? { cycle } : {},
    );
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'failed' };
    const parsed = mboGroupDetailSchema.safeParse(await response.json());
    return parsed.success && parsed.data.identity.slug === slug
      ? { status: 'ok', detail: parsed.data }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
export const loadMboGroupDetail = cache(getMboGroupDetail);
