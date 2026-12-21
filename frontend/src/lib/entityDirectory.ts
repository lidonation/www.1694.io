export const entityKinds = [
  'organisation',
  'company',
  'open_source_project',
  'dao',
  'member_based_organisation',
  'community_group',
  'person',
] as const;
// Mirror the backend's entitiesQuerySchema: q max 512, ENTITIES_PAGE_SIZE 24.
export const entitySearchMaxLength = 512;
export const entityDirectoryPageSize = 24;
/** Largest Awarded first (default), name A to Z, or most proposals first. */
export const entitySorts = ['name', 'proposals', 'awarded'] as const;
export type EntitySort = (typeof entitySorts)[number];
export const defaultEntitySort: EntitySort = 'awarded';

const isEntityPage = (page: number) =>
  Number.isSafeInteger(page) &&
  page >= 1 &&
  Number.isSafeInteger((page - 1) * entityDirectoryPageSize);

export type EntityDirectoryState = {
  q: string;
  kind?: (typeof entityKinds)[number];
  profile?: 'claimed' | 'unclaimed';
  sort?: Exclude<EntitySort, 'awarded'>;
  page: number;
};

/** The ranking a state asks for; an unwritten sort is the default. */
export const entityDirectorySort = (state: EntityDirectoryState): EntitySort =>
  state.sort ?? defaultEntitySort;

export function parseEntityDirectory(params: URLSearchParams) {
  const state: EntityDirectoryState = { q: '', page: 1 };
  const dropped = new Set<string>();
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    const value = values[0];
    if (values.length > 1) dropped.add(key);
    switch (key) {
      case 'q':
        if (value.trim().length <= entitySearchMaxLength)
          state.q = value.trim();
        else dropped.add(key);
        break;
      case 'kind':
        if (
          entityKinds.includes(value as EntityDirectoryState['kind'] & string)
        )
          state.kind = value as EntityDirectoryState['kind'];
        else dropped.add(key);
        break;
      case 'profile':
        if (value === 'claimed' || value === 'unclaimed') state.profile = value;
        else dropped.add(key);
        break;
      case 'sort':
        if (value === 'name' || value === 'proposals') state.sort = value;
        else dropped.add(key);
        break;
      case 'page': {
        const page = Number(value);
        if (/^[1-9][0-9]*$/.test(value) && isEntityPage(page))
          state.page = page;
        else dropped.add(key);
        break;
      }
      default:
        dropped.add(key);
    }
  }
  return { state, dropped: [...dropped] };
}

// Writes only values parseEntityDirectory accepts, so a write never needs a
// correction: an over-long search is cut to the backend limit and an unusable
// page is left out.
export function entityDirectoryQuery(state: EntityDirectoryState) {
  const params = new URLSearchParams();
  const q = state.q.trim().slice(0, entitySearchMaxLength).trim();
  if (q) params.set('q', q);
  if (state.kind) params.set('kind', state.kind);
  if (state.profile) params.set('profile', state.profile);
  if (state.sort) params.set('sort', state.sort);
  if (state.page > 1 && isEntityPage(state.page))
    params.set('page', String(state.page));
  return params.toString();
}

export function entityDirectoryNavigation(
  current: string,
  changes: Partial<EntityDirectoryState>,
) {
  const { state } = parseEntityDirectory(new URLSearchParams(current));
  const discoveryChanged = ['q', 'kind', 'profile', 'sort'].some(
    (key) => key in changes,
  );
  const next = { ...state, ...changes, ...(discoveryChanged && { page: 1 }) };
  return {
    query: entityDirectoryQuery(next),
    method: 'q' in changes ? ('replace' as const) : ('push' as const),
  };
}

// Accepts `location.search` (leading `?`) or `searchParams.toString()`;
// encoding differences such as `%20` and `+` are not corrections.
export function entityDirectoryLocation(current: string) {
  const params = new URLSearchParams(current);
  const parsed = parseEntityDirectory(params);
  const query = entityDirectoryQuery(parsed.state);
  return {
    ...parsed,
    correction:
      query !== params.toString()
        ? { query, method: 'replace' as const }
        : null,
  };
}
