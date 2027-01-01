import { earlyTreasuryPath } from '@/lib/analyticsAddress';
import { listSearchHref, type SearchableList } from '@/lib/listSearch';
import type { GroupState, SearchHit } from '@/lib/globalSearch';

/** Shortest query the global search sends: one letter matches everything. */
export const GLOBAL_SEARCH_MIN = 2;

/** Results each model shows before its "More" link. */
export const GLOBAL_SEARCH_PER_GROUP = 3;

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

/** Pages that are no record of a model. `terms` are the English names people search in any language. */
const searchPages = [
  {
    key: 'earlyTreasury',
    href: earlyTreasuryPath,
    terms: 'MIR Move Instantaneous Rewards genesis keys Catalyst treasury',
  },
] as const;

type PageText =
  `pages.${(typeof searchPages)[number]['key']}.${'title' | 'detail' | 'keywords'}`;

/** Lower case, with one space in place of spaces and punctuation. */
const plain = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, ' ');
/** Japanese and Chinese put no space between words, nor always beside a Latin one. */
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Finds pages on the spot: each word of the query has to start a word of the page's text. */
export function findPages(
  query: string,
  t: (key: PageText) => string,
): SearchHit[] {
  const words = plain(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  return searchPages.flatMap(({ key, href, terms }) => {
    const title = t(`pages.${key}.title`);
    const text = ` ${plain([title, terms, t(`pages.${key}.keywords`)].join(' '))}`;
    const joined = text.replaceAll(' ', '');
    const found = words.every((word) =>
      unspaced.test(word) ? joined.includes(word) : text.includes(` ${word}`),
    );
    return found ? [{ href, title, detail: t(`pages.${key}.detail`) }] : [];
  });
}

/** What a group's placeholders need to stand in for it. */
function roomOf(group: GroupState | undefined) {
  if (group?.status === 'ok')
    return { rows: group.hits.length, scope: group.scope };
  if (group?.status === 'loading')
    return { rows: group.rows, scope: group.scope };
  return {};
}

/**
 * Placeholders for a new query, sized to what each group held for the last one:
 * most keystrokes change a few results, so most groups stay where they are.
 */
export const loadingGroups = (
  q: string,
  previous: readonly GroupState[],
): GroupState[] =>
  groupsWithoutResults(q, 'loading').map((group) => ({
    ...group,
    ...roomOf(previous.find(({ kind }) => kind === group.kind)),
  }));

/** A group with nothing to show is left out, unless it names its scope. */
export function isGroupShown(group: GroupState) {
  if (group.status === 'error') return true;
  const { rows, scope } = roomOf(group);
  return rows !== 0 || Boolean(scope);
}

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
