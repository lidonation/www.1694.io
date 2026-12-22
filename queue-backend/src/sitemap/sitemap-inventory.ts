import { bech32 } from 'bech32';
import { z } from 'zod';

/** Reads one public API path; null on 404, an error on anything else. */
export type Read = (path: string) => Promise<unknown>;

export const SITEMAP_LOCALES = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
export const SITEMAP_FILE_LIMIT = 50_000;
/** A runaway pager stops here. */
const MAX_PAGES = 2_000;

const pages = z.number().int().nonnegative();
const dreps = z.object({
  data: z.array(z.object({ view: z.string() })),
  totalPages: pages,
});
const actions = z.object({
  data: z.array(z.object({ id: z.string() })),
  totalPages: pages,
});
const proposals = z.object({
  data: z.array(z.object({ id: z.string() })),
  last_page: pages,
});
const entities = z.object({
  data: z.array(z.object({ slug: z.string() })),
  totalPages: pages,
});
const groups = z.object({
  entries: z.array(
    z.object({
      slug: z.string(),
      cycles: z.array(z.object({ slug: z.string() })),
    }),
  ),
});

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Every row of a paged list. A missing or malformed page fails the whole run. */
async function all<T>(
  read: Read,
  path: (page: number) => string,
  parse: (body: unknown) => { rows: T[]; last: number },
): Promise<T[]> {
  const rows: T[] = [];
  let last = 1;
  for (let page = 1; page <= last; page++) {
    const result = parse(await read(path(page)));
    rows.push(...result.rows);
    last = result.last;
    if (last > MAX_PAGES) throw new Error(`Too many pages: ${path(page)}`);
  }
  return rows;
}

/** Profile tabs that are public. Notes are never listed. */
function drepPaths(view: string): string[] {
  const automatic = ['drep_always_abstain', 'drep_always_no_confidence'];
  if (!automatic.includes(view)) {
    const decoded = bech32.decodeUnsafe(view, 200);
    if (!decoded || !['drep', 'drep_script'].includes(decoded.prefix))
      return [];
  }
  const profile = `/en/dreps/${view}`;
  const tabs = automatic.includes(view)
    ? ['timeline', 'delegators']
    : ['timeline', 'votes', 'delegators'];
  return [profile, ...tabs.map((tab) => `${profile}/${tab}`)];
}

function fixedPaths(): string[] {
  const localized = SITEMAP_LOCALES.flatMap((locale) =>
    ['', '/dreps', '/dreps/list'].map((path) => `/${locale}${path}`),
  );
  const english = [
    '/sitemap',
    '/learn/cip-1694',
    '/learn/cardano-governance-constitution',
    '/cardano-governance-actions',
    '/cardano-governance-proposals',
    '/cardano-governance-surveys',
    '/cardano-mbos-groups',
    '/cardano-treasury-funded-entities',
  ].map((path) => `/en${path}`);
  return [...localized, ...english];
}

/** Locale-prefixed paths per section, split into files of at most `limit`. */
export async function sitemapFiles(
  read: Read,
  limit = SITEMAP_FILE_LIMIT,
): Promise<{ name: string; paths: string[] }[]> {
  // One request at a time, so a run is never a burst against the API.
  const drepRows = await all(
    read,
    (page) => `/dreps?page=${page}`,
    (body) => {
      const result = dreps.parse(body);
      return { rows: result.data, last: result.totalPages };
    },
  );
  const actionRows = await all(
    read,
    (page) => `/governance-actions?page=${page}&pageSize=100`,
    (body) => {
      const result = actions.parse(body);
      return { rows: result.data, last: result.totalPages };
    },
  );
  const groupRows = groups.parse(await read('/funding-groups')).entries;
  const proposalRows: { id: string }[] = [];
  for (const group of groupRows) {
    for (const cycle of group.cycles) {
      const query = new URLSearchParams({
        group: group.slug,
        cycle: cycle.slug,
      });
      proposalRows.push(
        ...(await all(
          read,
          (page) => `/actions-proposals?${query}&page=${page}`,
          (body) => {
            const result = proposals.parse(body);
            return { rows: result.data, last: result.last_page };
          },
        )),
      );
    }
  }
  const entityRows = await all(
    read,
    (page) => `/entities?page=${page}`,
    (body) => {
      const result = entities.parse(body);
      return { rows: result.data, last: result.totalPages };
    },
  );
  // An empty core list is an upstream fault, not a site with nothing on it.
  if (!drepRows.length || !actionRows.length || !proposalRows.length)
    throw new Error('Sitemap source returned an empty list');

  const sections: Record<string, string[]> = {
    pages: fixedPaths(),
    dreps: drepRows.flatMap((row) => drepPaths(row.view)),
    'governance-actions': actionRows.map(
      (row) => `/en/cardano-governance-actions/${encodeURIComponent(row.id)}`,
    ),
    'budget-proposals': proposalRows.map(
      (row) => `/en/cardano-governance-proposals/${encodeURIComponent(row.id)}`,
    ),
    organisations: [
      ...groupRows
        .filter((group) => SLUG.test(group.slug))
        .map((group) => `/en/cardano-mbos-groups/${group.slug}`),
      ...entityRows
        .filter((entity) => SLUG.test(entity.slug))
        .map((entity) => `/en/cardano-treasury-funded-entities/${entity.slug}`),
    ],
  };
  return Object.entries(sections).flatMap(([section, found]) => {
    const paths = [...new Set(found)].sort();
    return Array.from(
      { length: Math.ceil(paths.length / limit) },
      (_, index) => ({
        name: `${section}-${index + 1}`,
        paths: paths.slice(index * limit, (index + 1) * limit),
      }),
    );
  });
}
