import { z } from 'zod';
import { OG_LOCALES } from '../og-images/queue';
import { canonicalDRepId } from '../og-images/types/drep';

/** Reads one public API path; null on 404, an error on anything else. */
export type Read = (path: string) => Promise<unknown>;

/** Well under the protocol's 50,000, so a file stays small enough to cache. */
export const SITEMAP_FILE_LIMIT = 10_000;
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
      cycles: z.array(
        z.object({ slug: z.string(), round: z.string().optional() }),
      ),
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
    // A page the list says exists but has no rows is an upstream fault.
    if (!result.rows.length && (page > 1 || result.last > 1))
      throw new Error(`Empty page: ${path(page)}`);
    rows.push(...result.rows);
    last = result.last;
    if (last > MAX_PAGES) throw new Error(`Too many pages: ${path(page)}`);
  }
  return rows;
}

/** The directory API does not list the automatic options, but they have pages. */
const AUTOMATIC_OPTIONS = ['drep_always_abstain', 'drep_always_no_confidence'];

/** Profile tabs that are public. Notes are never listed. */
const profilePaths = (id: string, tabs: string[]) =>
  ['', ...tabs].map((tab) => `/en/dreps/${id}${tab && `/${tab}`}`);

/** The API lists CIP-129 IDs; the canonical profile address is CIP-105. */
function drepPaths(view: string): string[] {
  const id = canonicalDRepId(view);
  return id ? profilePaths(id, ['timeline', 'votes', 'delegators']) : [];
}

function fixedPaths(): string[] {
  const localized = OG_LOCALES.flatMap((locale) =>
    ['', '/dreps', '/dreps/list'].map((path) => `/${locale}${path}`),
  );
  const english = [
    '/sitemap',
    '/roadmap',
    '/analytics/treasury-before-governance',
    '/learn/ai-agents',
    '/learn/api',
    '/learn/cip-1694',
    '/learn/cardano-governance-action-types',
    '/learn/cardano-governance-constitution',
    '/cardano-governance-actions',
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
    (page) => `/dreps?includeRetired=true&perPage=100&page=${page}`,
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
  // The bare proposals address canonicalises to a group's cycle, so list those.
  const cyclePaths: string[] = [];
  for (const group of groupRows) {
    for (const cycle of group.cycles) {
      // The proposals page does not offer payments made before governance.
      if (cycle.round === 'record') continue;
      const query = new URLSearchParams({
        group: group.slug,
        cycle: cycle.slug,
      });
      cyclePaths.push(`/en/cardano-governance-proposals?${query}`);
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
  if (
    [drepRows, actionRows, groupRows, proposalRows, entityRows].some(
      (rows) => !rows.length,
    )
  )
    throw new Error('Sitemap source returned an empty list');

  const sections: Record<string, string[]> = {
    pages: [...fixedPaths(), ...cyclePaths],
    dreps: [
      ...AUTOMATIC_OPTIONS.flatMap((id) =>
        profilePaths(id, ['timeline', 'delegators']),
      ),
      ...drepRows.flatMap((row) => drepPaths(row.view)),
    ],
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
