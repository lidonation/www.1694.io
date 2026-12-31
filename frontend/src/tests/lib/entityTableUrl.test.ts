import { expect, test } from 'vitest';
import {
  entityApiQuery,
  entityCanonicalQuery,
  entityDirectoryNavigation,
  entityDirectoryQuery,
  entityTableSorts,
  onlyReordered,
  parseEntityDirectory,
} from '@/lib/entityDirectory';

const parse = (query: string) =>
  parseEntityDirectory(new URLSearchParams(query));

test('the table keeps its own settings, wherever the view stands in the address', () => {
  expect(parse('sort=paid&dir=asc&currency=USDM&page=2&view=table')).toEqual({
    state: {
      view: 'table',
      q: '',
      sort: 'paid',
      dir: 'asc',
      currency: 'USDM',
      page: 2,
    },
    dropped: [],
  });
});

test.each(['network', 'cards', ''])(
  'view "%s" falls back to the cards and is reported',
  (view) => {
    expect(parse(`view=${view}`)).toEqual({
      state: { q: '', page: 1 },
      dropped: ['view'],
    });
  },
);

test('the cards drop what only the table has, and the table drops what it does not know', () => {
  const settings = ['sort', 'dir', 'currency'];
  const cards = parse('sort=paid&dir=asc&currency=USDM');
  expect(cards).toEqual({ state: { q: '', page: 1 }, dropped: settings });
  expect(parse('view=table&sort=money&dir=up&currency=ADA').dropped).toEqual(
    settings,
  );
});

test.each(entityTableSorts)(
  '%s sorts both ways in one address each',
  (sort) => {
    const usual = sort === 'name' ? 'asc' : 'desc';
    const query = (dir: 'asc' | 'desc') =>
      entityDirectoryQuery({
        view: 'table',
        q: '',
        page: 1,
        sort: sort === 'awarded' ? undefined : sort,
        dir,
      });
    const written =
      sort === 'awarded' ? 'view=table' : `view=table&sort=${sort}`;
    const other = usual === 'asc' ? 'desc' : 'asc';
    expect(query(usual)).toBe(written);
    expect(query(other)).toBe(`${written}&dir=${other}`);
    expect(entityDirectoryQuery(parse(query(other)).state)).toBe(query(other));
  },
);

test('changing the view keeps the search and filters and drops the page', () => {
  expect(
    entityDirectoryNavigation('q=Ada&kind=company&profile=claimed&page=3', {
      view: 'table',
    }),
  ).toEqual({
    query: 'view=table&q=Ada&kind=company&profile=claimed',
    method: 'push',
  });
  expect(
    entityDirectoryNavigation(
      'view=table&q=Ada&kind=dao&sort=paid&dir=asc&currency=USDM&page=2',
      { view: undefined },
    ).query,
  ).toBe('q=Ada&kind=dao');
  expect(
    entityDirectoryNavigation('view=table&sort=proposals', { view: undefined })
      .query,
  ).toBe('sort=proposals');
});

test('the API is asked for 50 rows and the order of the Proposals column', () => {
  expect(entityApiQuery({ q: '', page: 1, sort: 'proposals' })).toBe(
    'sort=proposals',
  );
  const table = new URLSearchParams(
    entityApiQuery(parse('view=table&kind=dao&sort=proposals&page=2').state),
  );
  expect(Object.fromEntries(table)).toEqual({
    kind: 'dao',
    sort: 'off-chain-proposals',
    page: '2',
    limit: '50',
  });
});

test('the canonical address leaves out every setting of the table', () => {
  const canonical = (query: string) => entityCanonicalQuery(parse(query).state);
  expect(
    canonical('view=table&q=Ada&sort=paid&dir=asc&currency=USDM&page=2'),
  ).toBe('q=Ada');
  expect(canonical('kind=dao&sort=name&page=2')).toBe(
    'kind=dao&sort=name&page=2',
  );
});

test('only a new order of the same table counts as reordering', () => {
  const from = 'view=table&q=Ada&page=2';
  expect(onlyReordered(from, 'view=table&q=Ada&sort=paid')).toBe(true);
  expect(onlyReordered(from, 'view=table&q=Ada&currency=USDM')).toBe(true);
  expect(onlyReordered(from, 'view=table&q=Ada&page=3')).toBe(false);
  expect(onlyReordered(from, 'view=table&q=Bob&sort=paid')).toBe(false);
  expect(onlyReordered('q=Ada', 'q=Ada&sort=name')).toBe(false);
});
