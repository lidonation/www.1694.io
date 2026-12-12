export type DirectorySearchParams = Record<
  string,
  string | string[] | undefined
>;

export const directoryFilters = [
  { key: 'onChainStatus', param: 'on_chain', values: ['active', 'inactive'] },
  {
    key: 'campaignStatus',
    param: 'campaign',
    values: ['claimed', 'unclaimed'],
  },
  { key: 'type', param: 'type', values: ['has_script'] },
  { key: 'includeRetired', param: 'include_retired', values: ['true'] },
] as const;

export type DirectoryFilterKey = (typeof directoryFilters)[number]['key'];
export type DirectoryParam =
  (typeof directoryFilters)[number]['param'] | 's' | 'sort' | 'order';

/** Rows per directory page; mirrors the API's GET /dreps perPage default. */
export const directoryPageSize = 24;

const sorts = ['voting_power', 'live_stake', 'delegators', 'votes'] as const;
export const directoryMatchSortOptions = ['match-desc', 'match-asc'] as const;
const orders = ['desc', 'asc'] as const;
const defaultSort = 'voting_power-desc' as const;
const browseSorts = [defaultSort, 'live_stake-desc', 'live_stake-asc'] as const;

export const directorySortOptions = sorts.flatMap((sort) =>
  orders.map((order) => `${sort}-${order}` as const),
);

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;
const choice = (value: string | undefined, values: readonly string[]) =>
  values.includes(value) ? value : undefined;

/**
 * Without a search the API pages by voting power or stored live stake, so
 * other sorts, match ranking and the campaign filter need a search term. The
 * API trims the term, so a blank one is no search.
 */
export const hasDirectorySearch = (query?: string) => !!query?.trim();

type DirectorySortChoice =
  | (typeof directorySortOptions)[number]
  | (typeof directoryMatchSortOptions)[number];

/** Sort menu choices depend on which numbered gateway query can serve them. */
export function directorySortChoices(
  query: string,
  allowMatch: boolean,
): readonly DirectorySortChoice[] {
  if (!hasDirectorySearch(query)) return browseSorts;
  return allowMatch
    ? [...directorySortOptions, ...directoryMatchSortOptions]
    : directorySortOptions;
}

export function parseDirectoryState(
  params: DirectorySearchParams,
  matchEligible = false,
) {
  const query = first(params.s) || '';
  const searched = hasDirectorySearch(query);
  const requested = first(params.sort);
  const requestedSort =
    searched || requested === 'live_stake' ? requested : undefined;
  const matchByDefault = requestedSort === 'match' && !matchEligible;
  const page = Number(first(params.page));
  const filters = Object.fromEntries(
    directoryFilters.map(({ key, param, values }) => [
      key,
      key === 'campaignStatus' && !searched
        ? undefined
        : choice(first(params[param]), values),
    ]),
  ) as Record<DirectoryFilterKey, string | undefined>;
  return {
    query,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    sort:
      requestedSort === 'match' && matchEligible
        ? 'match'
        : choice(requestedSort, sorts) || 'voting_power',
    order:
      ((searched || requestedSort === 'live_stake') &&
        !matchByDefault &&
        choice(first(params.order), orders)) ||
      'desc',
    ...filters,
  };
}
export type DirectoryState = ReturnType<typeof parseDirectoryState>;
export type DirectoryFilterState = Pick<DirectoryState, DirectoryFilterKey>;

export const directoryFilterState = (
  state: DirectoryFilterState,
): DirectoryFilterState => ({
  onChainStatus: state.onChainStatus,
  campaignStatus: state.campaignStatus,
  type: state.type,
  includeRetired: state.includeRetired,
});

export const directoryFilterParams = (filters: Partial<DirectoryFilterState>) =>
  Object.fromEntries(
    directoryFilters.map(({ key, param }) => [param, filters[key]]),
  ) as Record<(typeof directoryFilters)[number]['param'], string | undefined>;

// Clear filters: drop the search and every filter, keep sort and anything else.
export const directoryDiscoveryReset = () => ({
  ...directoryFilterParams({}),
  s: undefined,
});

export function appliedDirectoryFilters(state: DirectoryFilterState) {
  return directoryFilters.flatMap(({ key, param }) => {
    const value = state[key];
    return value ? [{ key, param, value }] : [];
  });
}

// Every search, filter or sort change lands on page 1 of the new result.
export function directoryQuery(
  current: string,
  changes: Partial<Record<DirectoryParam, string | undefined>>,
) {
  const params = new URLSearchParams(current);
  for (const [param, value] of Object.entries(changes)) {
    if (value) params.set(param, value);
    else params.delete(param);
  }
  params.set('page', '1');
  return params.toString();
}

// Only the base list and its pages are indexable. A search, filter or sort
// variant keeps its own canonical so a shared link is not folded into page 1.
export function directoryCanonical(state: DirectoryState) {
  const params = new URLSearchParams();
  if (state.query) params.set('s', state.query);
  for (const { param, value } of appliedDirectoryFilters(state)) {
    params.set(param, value);
  }
  if (`${state.sort}-${state.order}` !== defaultSort) {
    params.set('sort', state.sort);
    params.set('order', state.order);
  }
  const indexable = params.size === 0;
  if (state.page > 1) params.set('page', String(state.page));
  return { query: params.toString(), indexable };
}

// Metadata describes the URL variant, independently of the visitor's session.
export const directoryRouteCanonical = (params: DirectorySearchParams) =>
  directoryCanonical(parseDirectoryState(params, true));
