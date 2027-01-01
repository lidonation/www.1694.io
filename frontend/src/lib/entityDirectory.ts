import { awardSources, type AwardSource } from './entityBodyOfWork';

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
/** The table is denser, so it asks the API for a longer page. */
export const entityTablePageSize = 50;
/** Largest Awarded first (default), name A to Z, or most proposals first. */
export const entitySorts = ['name', 'proposals', 'awarded'] as const;
/** Every column the table can sort, both ways. */
export const entityTableSorts = [
  'awarded',
  'paid',
  'name',
  'received',
  'administered',
  'proposals',
  'last-award',
] as const;
export type EntitySort = (typeof entityTableSorts)[number];
export const defaultEntitySort = 'awarded' satisfies EntitySort;
export const entitySortDirections = ['asc', 'desc'] as const;
export type EntitySortDirection = (typeof entitySortDirections)[number];
/** Currencies in the data besides ada, which is the unwritten default. */
export const entityCurrencies = ['USDM', 'USD'] as const;

const entityViews = ['table', 'network'] as const;
export const networkShows = ['picture', 'list'] as const;
export const networkLinkKinds = [
  'received',
  'administered',
  'related',
  'role',
] as const;
/** A node as the API and the address name it. */
export const networkNodeId =
  /^(?:funder|entity|person):[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type EntityDirectoryState = {
  /** Cards when absent. */
  view?: (typeof entityViews)[number];
  q: string;
  kind?: (typeof entityKinds)[number];
  profile?: 'claimed' | 'unclaimed';
  sort?: Exclude<EntitySort, typeof defaultEntitySort>;
  /** Table only, and only when it is not the usual direction of the sort. */
  dir?: EntitySortDirection;
  /** The one currency that sorts the table's amounts, or sizes the network's nodes. */
  currency?: (typeof entityCurrencies)[number];
  /** Network only: a picture when absent, or a list on a phone. */
  show?: (typeof networkShows)[number];
  /** The rest is for the network only. The node whose details are open. */
  node?: string;
  source?: AwardSource;
  link?: (typeof networkLinkKinds)[number];
  people?: 'off';
  /** The last year whose links show. */
  until?: string;
  /** Leaves out awards without a published date. */
  undated?: 'off';
  page: number;
};

const oneOf = <T extends string>(values: readonly T[], value: string) =>
  values.find((candidate) => candidate === value);

/** What only the network has, in the order of its address. */
const networkSettings = {
  show: (value) => oneOf(networkShows, value),
  node: (value) => {
    const [kind, name] = value.split(':');
    const known = kind !== 'funder' || oneOf(awardSources, name);
    return known && networkNodeId.test(value) ? value : undefined;
  },
  source: (value) => oneOf(awardSources, value),
  link: (value) => oneOf(networkLinkKinds, value),
  people: (value) => oneOf(['off'], value),
  until: (value) => (/^20\d\d$/.test(value) ? value : undefined),
  undated: (value) => oneOf(['off'], value),
} satisfies {
  [Key in keyof EntityDirectoryState]?: (
    value: string,
  ) => EntityDirectoryState[Key];
};
const networkKeys = Object.keys(
  networkSettings,
) as (keyof typeof networkSettings)[];

/** A phone starts with the list. */
export const networkPreset = (isMobile: boolean) =>
  isMobile ? 'list' : 'picture';

export const entityPageSize = ({ view }: Pick<EntityDirectoryState, 'view'>) =>
  view === 'table' ? entityTablePageSize : entityDirectoryPageSize;

const isEntityPage = (page: number, pageSize: number) =>
  Number.isSafeInteger(page) &&
  page >= 1 &&
  Number.isSafeInteger((page - 1) * pageSize);

/** The ranking a state asks for; an unwritten sort is the default. */
export const entityDirectorySort = (state: EntityDirectoryState): EntitySort =>
  state.sort ?? defaultEntitySort;

/** A name starts at A, everything else with the most or the newest. */
export const usualDirection = (sort: EntitySort): EntitySortDirection =>
  sort === 'name' ? 'asc' : 'desc';

export const entitySortDirection = (state: EntityDirectoryState) =>
  state.dir ?? usualDirection(entityDirectorySort(state));

/** Defaults stay unwritten, so each order has one address. */
export const entityOrder = (
  sort: EntitySort,
  dir: EntitySortDirection,
): Pick<EntityDirectoryState, 'sort' | 'dir'> => ({
  sort: sort === defaultEntitySort ? undefined : sort,
  dir: dir === usualDirection(sort) ? undefined : dir,
});

/** The sort as this view can use it: the cards have fewer than the table. */
function sortFor(
  view: EntityDirectoryState['view'],
  sort: string | undefined,
): EntityDirectoryState['sort'] {
  if (view === 'network') return undefined;
  const known = oneOf(view ? entityTableSorts : entitySorts, sort ?? '');
  return known === defaultEntitySort ? undefined : known;
}

export function parseEntityDirectory(params: URLSearchParams) {
  const state: EntityDirectoryState = { q: '', page: 1 };
  const dropped = new Set<string>();
  // The other settings depend on the view, wherever it stands in the address.
  state.view = oneOf(entityViews, params.get('view') ?? '');
  let dir: EntitySortDirection | undefined;
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    const value = values[0];
    if (values.length > 1) dropped.add(key);
    switch (key) {
      case 'view':
        if (!state.view) dropped.add(key);
        break;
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
        state.sort = sortFor(state.view, value);
        if (!state.sort) dropped.add(key);
        break;
      case 'dir':
        dir =
          state.view === 'table'
            ? oneOf(entitySortDirections, value)
            : undefined;
        if (!dir) dropped.add(key);
        break;
      case 'currency':
        state.currency = state.view
          ? oneOf(entityCurrencies, value)
          : undefined;
        if (!state.currency) dropped.add(key);
        break;
      case 'page': {
        const page = Number(value);
        if (
          state.view !== 'network' &&
          /^[1-9][0-9]*$/.test(value) &&
          isEntityPage(page, entityPageSize(state))
        )
          state.page = page;
        else dropped.add(key);
        break;
      }
      default: {
        const setting = networkKeys.find((known) => known === key);
        const read =
          setting &&
          state.view === 'network' &&
          networkSettings[setting](value);
        if (read) Object.assign(state, { [key]: read });
        else dropped.add(key);
      }
    }
  }
  if (dir && dir !== usualDirection(entityDirectorySort(state)))
    state.dir = dir;
  return { state, dropped: [...dropped] };
}

// Writes only values parseEntityDirectory accepts, so a write never needs a
// correction: an over-long search is cut to the backend limit and an unusable
// page is left out.
export function entityDirectoryQuery(state: EntityDirectoryState) {
  const params = new URLSearchParams();
  if (state.view) params.set('view', state.view);
  const q = state.q.trim().slice(0, entitySearchMaxLength).trim();
  if (q) params.set('q', q);
  if (state.kind) params.set('kind', state.kind);
  if (state.profile) params.set('profile', state.profile);
  const sort = sortFor(state.view, state.sort);
  if (sort) params.set('sort', sort);
  if (state.view === 'table') {
    const { dir } = entityOrder(
      sort ?? defaultEntitySort,
      entitySortDirection(state),
    );
    if (dir) params.set('dir', dir);
  }
  if (state.view && state.currency) params.set('currency', state.currency);
  if (state.view === 'network') {
    for (const key of networkKeys) {
      const value = state[key];
      if (value) params.set(key, value);
    }
  } else if (state.page > 1 && isEntityPage(state.page, entityPageSize(state)))
    params.set('page', String(state.page));
  return params.toString();
}

/** What the API is asked for. It has no views, only a page length and its own sorts. */
export function entityApiQuery(state: EntityDirectoryState) {
  const params = new URLSearchParams(entityDirectoryQuery(state));
  if (state.view === 'table') {
    params.delete('view');
    params.set('limit', String(entityTablePageSize));
    // The column shows off-chain proposals; `proposals` also counts governance actions.
    if (state.sort === 'proposals') params.set('sort', 'off-chain-proposals');
  }
  return params.toString();
}

/** Every view shows the same record, so the canonical address is the one of the cards. */
export const entityCanonicalQuery = (state: EntityDirectoryState) =>
  entityDirectoryQuery({
    ...state,
    view: undefined,
    // The pages of the table do not match the pages of the cards.
    page: state.view ? 1 : state.page,
  });

/** Whether two tables hold the same entities and differ only in their order. */
export function onlyReordered(from: string, to: string) {
  const [before, after] = [from, to].map((query) => {
    const { state } = parseEntityDirectory(new URLSearchParams(query));
    const { sort, dir, currency, ...rest } = state;
    return {
      table: state.view === 'table',
      order: [sort, dir, currency].join(),
      entities: entityDirectoryQuery({ ...rest, page: 1 }),
    };
  });
  return (
    before.table &&
    before.entities === after.entities &&
    before.order !== after.order
  );
}

export function entityDirectoryNavigation(
  current: string,
  changes: Partial<EntityDirectoryState>,
) {
  const { state } = parseEntityDirectory(new URLSearchParams(current));
  const discoveryChanged = [
    'view',
    'q',
    'kind',
    'profile',
    'sort',
    'dir',
    'currency',
  ].some((key) => key in changes);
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
