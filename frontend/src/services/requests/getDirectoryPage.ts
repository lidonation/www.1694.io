import { z } from 'zod';
import { urls } from '@/constants/urls';
import type { DirectoryState } from '@/lib/directory';
import { dRepPhraseProcessor } from '@/lib/utils';

const directoryResponse = z
  .object({
    data: z.array(
      z
        .object({ view: z.string(), given_name: z.string().nullish() })
        .passthrough(),
    ),
    totalItems: z.number().int().nonnegative(),
    currentPage: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .passthrough();

export async function getDirectoryPage(state: DirectoryState) {
  try {
    const url = new URL(`${urls.baseServerUrl.replace(/\/$/, '')}/dreps`);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const params = {
      s: dRepPhraseProcessor(state.query),
      page: String(state.page),
      sort: state.sort,
      order: state.order,
      onChainStatus: state.onChainStatus,
      campaignStatus: state.campaignStatus,
      includeRetired: state.includeRetired,
      type: state.type,
    };
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (!response.ok) return null;
    const result = directoryResponse.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
