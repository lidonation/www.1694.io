import { getMboGroups } from '@/services/requests/getMboGroups';
import { unstable_cache } from 'next/cache';
import { publicOrigin } from '@/lib/publicMetadata';
import { buildSitemap } from '@/lib/sitemap';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { getEntitySlugs } from '@/services/requests/getEntityProfile';
import { parseDirectoryState } from '@/lib/directory';

// The shared canonical origin, including #430's SITE_ORIGIN validation.
// Never use the incoming Host to construct sitemap URLs.
export const sitemapOrigin = publicOrigin;

const cachedInventory = unstable_cache(
  async (origin: string) => {
    const groups = await getMboGroups();
    if (!groups) throw new Error('Public group inventory unavailable');
    return buildSitemap({
      mboSlugs: groups.map((group) => group.slug),
      origin,
      directory: (page) =>
        getDirectoryPage(parseDirectoryState({ page: String(page) })),
      profile: getPublicDRep,
      // Both directory (#503) and profiles (#504) are published.
      entityPages: { directory: true, profileSlugs: await getEntitySlugs() },
    });
  },
  ['public-sitemap-v5'],
  { revalidate: 3600 },
);

// Collapse simultaneous cold requests before the persistent cache is populated.
const inFlight = new Map<string, Promise<string[]>>();
export function publicSitemapInventory(origin: string): Promise<string[]> {
  const pending = inFlight.get(origin);
  if (pending) return pending;
  const result = cachedInventory(origin).finally(() => inFlight.delete(origin));
  inFlight.set(origin, result);
  return result;
}
