import { drepRowPicture } from '@/lib/drepListIdentity';
import { entityLogoUrl } from '@/lib/entityProfile';
import { GLOBAL_SEARCH_PER_GROUP } from '@/lib/globalSearchModels';
import { listSearchHref } from '@/lib/listSearch';
import { publicApi } from '@/lib/publicApi';
import type { VisitKind } from '@/lib/recentVisits';
import { dRepPhraseProcessor } from '@/lib/utils';
import {
  siteSearches,
  type SearchHit as SearchMatch,
  type SearchModel,
} from '../../../packages/agent-tools/src/search';

export type SearchHit = {
  href: string;
  title: string;
  detail?: string;
  /** Profile picture or logo, routed the way its own directory loads it. */
  image?: string;
  /** A DRep whose picture the row left out, for DRepAvatar to look up. */
  pictureOf?: string;
};
export type SearchGroup = {
  kind: Exclude<VisitKind, 'voter'> | 'page';
  hits: SearchHit[];
  /** Rows the model's own search matched, when its API reports a count. */
  total?: number;
  /** A model whose API only searches one scope must name that scope. */
  scope?: string;
  /** The model's list page with the same search applied. Pages have no list. */
  moreHref?: string;
};

const enc = encodeURIComponent;
const short = (id: string) =>
  id.length > 24 ? `${id.slice(0, 14)}…${id.slice(-6)}` : id;

const kinds = {
  drep: 'drep',
  governance_action: 'action',
  budget_proposal: 'proposal',
  survey: 'survey',
  entity: 'entity',
  mbo: 'mbo',
} as const satisfies Record<SearchModel, SearchGroup['kind']>;

function toHit(
  model: SearchModel,
  pages: string,
  { path, name, type, logo, picture }: SearchMatch,
): SearchHit {
  const [id] = path;
  const hit = {
    href: [pages, ...path.map(enc)].join('/'),
    title: name ?? short(id),
  };
  if (model !== 'drep')
    return { ...hit, detail: type, image: logo && entityLogoUrl(logo) };
  const image = drepRowPicture(picture);
  return {
    ...hit,
    detail: name ? short(id) : undefined,
    image: typeof image === 'string' ? image : undefined,
    pictureOf: image === undefined ? id : undefined,
  };
}

/** One entry per model with a single-record page, in display order. */
export const searchers = siteSearches.map(({ model, list, pages, read }) => ({
  kind: kinds[model],
  moreHref: (q: string) => listSearchHref(list, q),
  run: async (q: string, signal: AbortSignal) => {
    const { hits, total, scope } = await read(
      // The API does not find every form of a DRep ID.
      model === 'drep' ? dRepPhraseProcessor(q) : q,
      publicApi(signal),
    );
    return { total, scope, hits: hits.map((hit) => toHit(model, pages, hit)) };
  },
}));

export type GroupState =
  | {
      kind: SearchGroup['kind'];
      status: 'loading';
      moreHref: string;
      /** Results the group last held, so its placeholders take that space. */
      rows?: number;
      /** The scope it last named, which keeps an empty group on screen. */
      scope?: string;
    }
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
