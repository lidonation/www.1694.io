import { listSearchHref, type SearchableList } from '@/lib/listSearch';
import type { GroupState } from '@/lib/globalSearch';

/** Shortest query the global search sends: one letter matches everything. */
export const GLOBAL_SEARCH_MIN = 2;

/**
 * The searched models in display order. The searches themselves load with the
 * first query, so every page can show the search button without their code.
 */
export const searchModels = [
  { kind: 'drep', list: '/dreps/list' },
  { kind: 'action', list: '/cardano-governance-actions' },
  { kind: 'proposal', list: '/cardano-governance-proposals' },
  { kind: 'survey', list: '/cardano-governance-surveys' },
  { kind: 'entity', list: '/cardano-treasury-funded-entities' },
  { kind: 'mbo', list: '/cardano-mbos-groups' },
] as const satisfies readonly {
  kind: GroupState['kind'];
  list: SearchableList;
}[];

/** What the search shows while its code loads, or when it cannot be loaded. */
export const groupsWithoutResults = (
  q: string,
  status: 'loading' | 'error',
): GroupState[] =>
  searchModels.map(({ kind, list }) => ({
    kind,
    status,
    moreHref: listSearchHref(list, q),
  }));
