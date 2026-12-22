import { mboDirectoryPath, mboPath, isMboSlug } from './mboRoutes';
import { locales } from '@/constants/locales';
import { headerDestinations } from '@/components/layout/header.types';
import { profileLookupId } from '@/lib/profileRoute';
import { profileTabPath, profileTabsFor } from '@/lib/profileTabs';
import {
  entityDirectoryPath,
  entityPath,
  isEntitySlug,
} from '@/lib/entityRoutes';
import { directoryPageSize } from '@/lib/directory';

export const sitemapPageLimit = 2;

type DirectoryPage = {
  data: { view: string }[];
  currentPage: number;
  totalItems: number;
  totalPages: number;
};
type ProfileResult =
  | { status: 'found'; drep: { view?: string | null } }
  | { status: 'not-found' | 'failed' };

export function sitemapRequestEligible(
  request: Request,
  origin: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const configured = new URL(origin);
  const incoming = new URL(request.url);
  const host = request.headers.get('host') ?? incoming.host;
  const protocol =
    request.headers.get('x-forwarded-proto') ?? incoming.protocol.slice(0, -1);
  return (
    env.NEXT_PUBLIC_NETWORK_ID === '1' &&
    host === configured.host &&
    protocol === 'https'
  );
}

/** A bounded subset, from public list rows and confirmed public identities only. */
export async function buildSitemap({
  origin,
  directory,
  profile,
  entityPages,
  mboSlugs,
}: {
  origin: string;
  directory: (page: number) => Promise<DirectoryPage | null>;
  profile: (id: string) => Promise<ProfileResult>;
  // Supply only when the page tickets publish real, indexable content.
  entityPages?: { directory: boolean; profileSlugs: readonly string[] };
  mboSlugs?: readonly string[];
}): Promise<string[]> {
  const urls = new Set<string>();
  for (const locale of locales.variants) {
    urls.add(`${origin}/${locale}`);
    urls.add(`${origin}/${locale}/dreps`);
  }
  urls.add(`${origin}/en/learn/cip-1694`);
  urls.add(`${origin}/en/learn/cardano-governance-constitution`);
  urls.add(`${origin}/en${headerDestinations.surveys}`);
  urls.add(`${origin}/en${headerDestinations.onChain}`);
  urls.add(`${origin}/en${headerDestinations.offChain}`);
  urls.add(`${origin}/en/sitemap`);
  if (entityPages?.directory) urls.add(`${origin}/en${entityDirectoryPath}`);
  // One malformed inventory slug must not take the whole sitemap down.
  for (const slug of entityPages?.profileSlugs ?? [])
    if (isEntitySlug(slug)) urls.add(`${origin}/en${entityPath(slug)}`);
  if (mboSlugs) {
    urls.add(`${origin}/en${mboDirectoryPath}`);
    for (const slug of mboSlugs)
      if (isMboSlug(slug)) urls.add(`${origin}/en${mboPath(slug)}`);
  }
  const ids = new Set<string>();
  let pageCount = 1;
  let totalItems: number | undefined;
  for (let page = 1; page <= pageCount; page++) {
    const result = await directory(page);
    if (
      !result ||
      result.currentPage !== page ||
      !Number.isSafeInteger(result.totalItems) ||
      result.totalItems < 0 ||
      result.totalPages !== Math.ceil(result.totalItems / directoryPageSize) ||
      result.data.length !==
        Math.min(
          directoryPageSize,
          Math.max(0, result.totalItems - (page - 1) * directoryPageSize),
        ) ||
      (totalItems !== undefined && result.totalItems !== totalItems)
    ) {
      throw new Error('Public sitemap directory inventory unavailable');
    }
    totalItems = result.totalItems;
    pageCount = Math.min(sitemapPageLimit, Math.max(1, result.totalPages));
    for (const locale of locales.variants) {
      urls.add(
        `${origin}/${locale}/dreps/list${page > 1 ? `?page=${page}` : ''}`,
      );
    }
    for (const row of result.data) {
      if (profileLookupId(row.view)) ids.add(row.view);
    }
  }
  // Four anonymous lookups at a time; no requests to Notes or editor endpoints.
  const rows = [...ids];
  for (let offset = 0; offset < rows.length; offset += 4) {
    await Promise.all(
      rows.slice(offset, offset + 4).map(async (id) => {
        const result = await profile(id);
        if (result.status === 'failed')
          throw new Error('Public sitemap profile inventory unavailable');
        if (result.status !== 'found') return;
        const view = result.drep.view;
        if (!view || profileLookupId(view) !== profileLookupId(id)) return;
        for (const tab of profileTabsFor(view)) {
          if (tab !== 'notes')
            urls.add(`${origin}/en${profileTabPath(view, tab)}`);
        }
      }),
    );
  }
  return [...urls].sort();
}

export function sitemapXml(urls: readonly string[]): string {
  const escape = (url: string) =>
    url.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[char]!,
    );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${escape(url)}</loc></url>`).join('')}</urlset>\n`;
}
