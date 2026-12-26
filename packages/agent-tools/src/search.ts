import { z } from 'zod';
import { drepName, drepNameSource } from './fields';
import type { PublicFetcher } from './public-fetcher';

/**
 * How 1694.io searches each public model by name. The site's own search and
 * the `search` tool both use this list. It is not part of the catalogue, so
 * the site can load it without the tools.
 */
export type SearchHit = {
  /** Last segments of the record's address, below `pages`. */
  path: string[];
  /** Null when the record has no name. */
  name: string | null;
  /** False when a DRep's name does not match its on-chain metadata. */
  verified?: boolean;
  /** What sort of record it is, within its model. */
  type?: string;
  /** Address of a logo the owner allows us to show. */
  logo?: string;
  /** What the site needs to show a DRep's picture. */
  picture?: { metadataStatus: string | null; metadata?: unknown };
};

export type SearchMatches = {
  hits: SearchHit[];
  /** All matches, when the API counts them. */
  total?: number;
  /** The API has matches it did not send and did not count. */
  more?: boolean;
  /** The one part of the model the API searched, when it is not all of it. */
  scope?: string;
};

const count = z.int().nonnegative().optional();
const text = z.string().nullish();
const named = (value: string | null | undefined) => value?.trim() || null;

const drepRows = z.object({
  data: z.array(
    z.object({
      view: z.string(),
      ...drepNameSource,
      // Self-declared: a malformed picture must not drop the row.
      metadata: z.unknown().optional(),
    }),
  ),
  totalItems: count,
});
const actionRows = z.object({
  data: z.array(z.object({ id: z.string(), title: text, type: text })),
  totalItems: count,
});
const proposalRows = z.object({
  groupName: z.string(),
  cycleLabel: text,
  data: z.array(z.object({ id: z.string(), title: z.string() })),
  total: count,
});
const surveyRows = z.object({
  data: z.array(
    z.object({
      tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
      survey_index: z.int().nonnegative(),
      title: text,
    }),
  ),
  next_cursor: z.unknown().optional(),
});
const entityRows = z.object({
  data: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      logoAllowed: z.boolean().nullish(),
      logo: z.object({ light: text }).nullish().catch(undefined),
    }),
  ),
  totalItems: count,
});
const mboRow = z.object({
  slug: z.string(),
  name: z.string(),
  kindLabel: z.string(),
  aliases: z.array(z.string()),
});
/** The directory answers with a list, or with a list under `entries`. */
export const directoryRows = <Row extends z.ZodType>(row: Row) =>
  z.union([
    z.array(row),
    z.object({ entries: z.array(row) }).transform(({ entries }) => entries),
  ]);

/** Whether a member organisation or group goes by a name like `query`. */
export const mboMatches = (
  { name, aliases }: { name: string; aliases: readonly string[] },
  query: string,
) =>
  [name, ...aliases].some((known) =>
    known.toLowerCase().includes(query.toLowerCase()),
  );

/** One entry per model with a single-record page, in display order. */
export const siteSearches = [
  {
    model: 'drep',
    list: '/dreps/list',
    pages: '/dreps',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const found = await api.get(['dreps'], drepRows, { s: query });
      return {
        total: found.totalItems,
        hits: found.data.map(({ view, metadata, ...row }) => ({
          path: [view],
          ...drepName(row),
          picture: { metadataStatus: row.metadataStatus, metadata },
        })),
      };
    },
  },
  {
    model: 'governance_action',
    list: '/cardano-governance-actions',
    pages: '/cardano-governance-actions',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const found = await api.get(['governance-actions'], actionRows, {
        q: query,
        pageSize: 10,
      });
      return {
        total: found.totalItems,
        hits: found.data.map((row) => ({
          path: [row.id],
          name: named(row.title),
          type: row.type ?? undefined,
        })),
      };
    },
  },
  {
    model: 'budget_proposal',
    list: '/cardano-governance-proposals',
    pages: '/cardano-governance-proposals',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const found = await api.get(['actions-proposals'], proposalRows, {
        search: query,
      });
      return {
        total: found.total,
        scope: [found.groupName, found.cycleLabel].filter(Boolean).join(' · '),
        hits: found.data.map(({ id, title }) => ({ path: [id], name: title })),
      };
    },
  },
  {
    model: 'survey',
    list: '/cardano-governance-surveys',
    pages: '/cardano-governance-surveys',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const found = await api.get(['surveys'], surveyRows, { q: query });
      return {
        more: Boolean(found.next_cursor),
        hits: found.data.map((row) => ({
          path: [row.tx_hash, String(row.survey_index)],
          name: named(row.title),
        })),
      };
    },
  },
  {
    model: 'entity',
    list: '/cardano-treasury-funded-entities',
    pages: '/cardano-treasury-funded-entities',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const found = await api.get(['entities'], entityRows, { q: query });
      return {
        total: found.totalItems,
        hits: found.data.map(({ slug, name, logoAllowed, logo }) => ({
          path: [slug],
          name,
          logo: (logoAllowed && logo?.light) || undefined,
        })),
      };
    },
  },
  {
    model: 'mbo',
    list: '/cardano-mbos-groups',
    pages: '/cardano-mbos-groups',
    async read(query: string, api: PublicFetcher): Promise<SearchMatches> {
      const groups = await api.get(['funding-groups'], directoryRows(mboRow));
      const hits = groups
        .filter((group) => mboMatches(group, query))
        .toSorted((a, b) => a.name.localeCompare(b.name, 'en'))
        .map(({ slug, name, kindLabel }) => ({
          path: [slug],
          name,
          type: kindLabel,
        }));
      return { total: hits.length, hits };
    },
  },
] as const;

export type SearchModel = (typeof siteSearches)[number]['model'];
