import { z } from 'zod';
import { urls } from '@/constants/urls';
import { dRepPhraseProcessor } from '@/lib/utils';
import { filterMboGroups, mboGroupsSchema } from '@/lib/mboGroups';
import type { VisitKind } from '@/lib/recentVisits';
import { drepMediaUrl } from '@/lib/drepListIdentity';
import { entityLogoUrl } from '@/lib/entityProfile';

/** Shortest query the global search sends: one letter matches everything. */
export const GLOBAL_SEARCH_MIN = 2;
/** Results each model shows before its "More" link. */
export const GLOBAL_SEARCH_PER_GROUP = 3;

export type SearchHit = {
  href: string;
  title: string;
  detail?: string;
  /** Profile picture or logo, routed the way its own directory loads it. */
  image?: string;
};
export type SearchGroup = {
  kind: Exclude<VisitKind, 'voter'>;
  hits: SearchHit[];
  /** Rows the model's own search matched, when its API reports a count. */
  total?: number;
  /** A model whose API only searches one scope must name that scope. */
  scope?: string;
  /** The model's list page with the same search applied. */
  moreHref: string;
};

const enc = encodeURIComponent;
const withQuery = (path: string, key: string, q: string) =>
  `${path}?${new URLSearchParams({ [key]: q })}`;

async function getJson(
  path: string,
  params: Record<string, string>,
  signal: AbortSignal,
) {
  const base = urls.baseServerUrl.replace(/\/$/, '');
  const url = new URL(`${base}/${path}`, globalThis.location?.href);
  if (!['http:', 'https:'].includes(url.protocol))
    throw new Error('Unsupported API protocol');
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error(`Search ${path} ${response.status}`);
  return (await response.json()) as unknown;
}

const total = z.number().int().nonnegative().optional();

const dreps = z.object({
  data: z.array(
    z.object({
      view: z.string(),
      given_name: z.string().nullish(),
      metadataStatus: z.string().nullish(),
      // Self-declared metadata: a malformed picture must not drop the row.
      metadata: z.unknown().optional(),
    }),
  ),
  totalItems: total,
});
const actions = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable(),
      type: z.string().nullable(),
    }),
  ),
  totalItems: total,
});
const proposals = z.object({
  groupName: z.string(),
  cycleLabel: z.string().nullish(),
  data: z.array(z.object({ id: z.string(), title: z.string() })),
  total,
});
const surveys = z.object({
  data: z.array(
    z.object({
      tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
      survey_index: z.number().int().nonnegative(),
      title: z.string().nullish(),
    }),
  ),
});
const entities = z.object({
  data: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      logoAllowed: z.boolean().nullish(),
      logo: z
        .object({ light: z.string().nullish() })
        .nullish()
        .catch(undefined),
    }),
  ),
  totalItems: total,
});

/** The DRep's metadata picture, through the API media proxy as in the directory. */
function drepImage(row: z.infer<typeof dreps>['data'][number]) {
  if (row.metadataStatus === 'unavailable') return undefined;
  const meta = row.metadata as
    | { json_metadata?: { body?: { image?: { contentUrl?: unknown } } } }
    | null
    | undefined;
  return drepMediaUrl(meta?.json_metadata?.body?.image?.contentUrl);
}

const short = (id: string) =>
  id.length > 24 ? `${id.slice(0, 14)}…${id.slice(-6)}` : id;

type Searcher = {
  kind: SearchGroup['kind'];
  moreHref: (q: string) => string;
  run: (
    q: string,
    signal: AbortSignal,
  ) => Promise<Omit<SearchGroup, 'kind' | 'moreHref'>>;
};

/** One entry per model with a single-record page, in display order. */
export const searchers: Searcher[] = [
  {
    kind: 'drep',
    moreHref: (q) => withQuery('/dreps/list', 's', q),
    run: async (q, signal) => {
      const data = dreps.parse(
        await getJson('dreps', { s: dRepPhraseProcessor(q) }, signal),
      );
      return {
        total: data.totalItems,
        hits: data.data.map((row) => ({
          href: `/dreps/${enc(row.view)}`,
          title: row.given_name?.trim() || short(row.view),
          detail: row.given_name?.trim() ? short(row.view) : undefined,
          image: drepImage(row),
        })),
      };
    },
  },
  {
    kind: 'action',
    moreHref: (q) => withQuery('/cardano-governance-actions', 'q', q),
    run: async (q, signal) => {
      const data = actions.parse(
        await getJson('governance-actions', { q, pageSize: '10' }, signal),
      );
      return {
        total: data.totalItems,
        hits: data.data.map((row) => ({
          href: `/cardano-governance-actions/${enc(row.id)}`,
          title: row.title?.trim() || short(row.id),
          detail: row.type ?? undefined,
        })),
      };
    },
  },
  {
    kind: 'proposal',
    moreHref: (q) => withQuery('/cardano-governance-proposals', 'search', q),
    run: async (q, signal) => {
      const data = proposals.parse(
        await getJson('actions-proposals', { search: q }, signal),
      );
      const scope = [data.groupName, data.cycleLabel]
        .filter(Boolean)
        .join(' · ');
      return {
        total: data.total,
        scope,
        hits: data.data.map((row) => ({
          href: `/cardano-governance-proposals/${enc(row.id)}`,
          title: row.title,
        })),
      };
    },
  },
  {
    kind: 'survey',
    moreHref: (q) => withQuery('/cardano-governance-surveys', 'q', q),
    run: async (q, signal) => {
      const data = surveys.parse(await getJson('surveys', { q }, signal));
      return {
        hits: data.data.map((row) => ({
          href: `/cardano-governance-surveys/${row.tx_hash}/${row.survey_index}`,
          title: row.title?.trim() || short(row.tx_hash),
        })),
      };
    },
  },
  {
    kind: 'entity',
    moreHref: (q) => withQuery('/cardano-treasury-funded-entities', 'q', q),
    run: async (q, signal) => {
      const data = entities.parse(await getJson('entities', { q }, signal));
      return {
        total: data.totalItems,
        hits: data.data.map((row) => ({
          href: `/cardano-treasury-funded-entities/${enc(row.slug)}`,
          title: row.name,
          // A logo is shown only with its permission, as the directory does.
          image:
            row.logoAllowed && row.logo?.light
              ? entityLogoUrl(row.logo.light)
              : undefined,
        })),
      };
    },
  },
  {
    kind: 'mbo',
    moreHref: (q) => withQuery('/cardano-mbos-groups', 'q', q),
    run: async (q, signal) => {
      const groups = mboGroupsSchema.parse(
        await getJson('funding-groups', {}, signal),
      );
      const matches = filterMboGroups(groups, { q });
      return {
        total: matches.length,
        hits: matches.map((group) => ({
          href: `/cardano-mbos-groups/${enc(group.slug)}`,
          title: group.name,
          detail: group.kindLabel,
        })),
      };
    },
  },
];

export type GroupState =
  | { kind: SearchGroup['kind']; status: 'loading'; moreHref: string }
  | { kind: SearchGroup['kind']; status: 'error'; moreHref: string }
  | ({ status: 'ok' } & SearchGroup);

/**
 * Runs every model's own search at once and reports each as it lands, so a
 * slow or failing model never holds back or empties the others.
 */
export function runGlobalSearch(
  q: string,
  signal: AbortSignal,
  onGroup: (group: GroupState) => void,
) {
  return Promise.allSettled(
    searchers.map(async ({ kind, moreHref, run }) => {
      const more = moreHref(q);
      onGroup({ kind, status: 'loading', moreHref: more });
      try {
        const result = await run(q, signal);
        if (signal.aborted) return;
        onGroup({
          kind,
          status: 'ok',
          moreHref: more,
          total: result.total,
          scope: result.scope,
          hits: result.hits.slice(0, GLOBAL_SEARCH_PER_GROUP),
        });
      } catch {
        if (!signal.aborted) onGroup({ kind, status: 'error', moreHref: more });
      }
    }),
  );
}
