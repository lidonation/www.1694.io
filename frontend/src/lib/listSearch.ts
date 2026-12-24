import type { PublicMetadataPath } from './publicMetadata';

/** Each public list with a search of its own, and the parameter it reads. */
const listSearchParams = {
  '/dreps/list': 's',
  '/cardano-governance-actions': 'q',
  '/cardano-governance-proposals': 'search',
  '/cardano-governance-surveys': 'q',
  '/cardano-treasury-funded-entities': 'q',
  '/cardano-mbos-groups': 'q',
} as const satisfies Partial<Record<PublicMetadataPath, string>>;

export type SearchableList = keyof typeof listSearchParams;

/** The address of a list with a search applied, below the locale. */
export function listSearchHref(list: SearchableList, term: string) {
  return `${list}?${new URLSearchParams({ [listSearchParams[list]]: term })}`;
}

/** The search parameter of a page, or undefined when it is not such a list. */
export const listSearchParam = (path: string): string | undefined =>
  Object.hasOwn(listSearchParams, path)
    ? listSearchParams[path as SearchableList]
    : undefined;
