import { expect, test } from 'vitest';
import {
  entityCanonicalQuery,
  entityDirectoryNavigation,
  entityDirectoryQuery,
  onlyReordered,
  parseEntityDirectory,
} from '@/lib/entityDirectory';

const parse = (query: string) =>
  parseEntityDirectory(new URLSearchParams(query));

test('the network keeps the filters, its currency and how it shows', () => {
  const query =
    'view=network&q=Ada&kind=company&profile=claimed&currency=USDM&show=list';
  const { state, dropped } = parse(query);
  expect(dropped).toEqual([]);
  expect(state).toEqual({
    view: 'network',
    q: 'Ada',
    kind: 'company',
    profile: 'claimed',
    currency: 'USDM',
    show: 'list',
    page: 1,
  });
  expect(entityDirectoryQuery(state)).toBe(query);
  expect(entityCanonicalQuery(state)).toBe(
    'q=Ada&kind=company&profile=claimed',
  );
});

test('the network drops the order and the page, and only it can show a picture', () => {
  expect(
    parse('view=network&sort=name&dir=asc&page=2&show=table').dropped,
  ).toEqual(['sort', 'dir', 'page', 'show']);
  expect(parse('view=table&show=list').dropped).toEqual(['show']);
  expect(parse('show=picture').dropped).toEqual(['show']);
});

test('changing to the network and back keeps the search and the filters', () => {
  const to = entityDirectoryNavigation(
    'view=table&q=Ada&kind=company&sort=paid&dir=asc&currency=USDM&page=2',
    { view: 'network' },
  );
  expect(to).toEqual({
    query: 'view=network&q=Ada&kind=company&currency=USDM',
    method: 'push',
  });
  expect(
    entityDirectoryNavigation(`${to.query}&show=list`, { view: undefined })
      .query,
  ).toBe('q=Ada&kind=company');
});

test('the network is never taken for a reordered table', () => {
  expect(onlyReordered('view=network', 'view=network&currency=USDM')).toBe(
    false,
  );
});

const everySetting =
  'view=network&kind=company&currency=USDM&show=list&node=entity%3Asundae-labs&source=project-catalyst&link=received&people=off&until=2026&undated=off';

test('the selected node, the filters, the currency and the year are in the address', () => {
  const { state, dropped } = parse(everySetting);
  expect(dropped).toEqual([]);
  expect(state).toEqual({
    view: 'network',
    q: '',
    kind: 'company',
    currency: 'USDM',
    show: 'list',
    node: 'entity:sundae-labs',
    source: 'project-catalyst',
    link: 'received',
    people: 'off',
    until: '2026',
    undated: 'off',
    page: 1,
  });
  expect(entityDirectoryQuery(state)).toBe(everySetting);
  expect(entityCanonicalQuery(state)).toBe('kind=company');
});

test.each(['funder:amaru', 'entity:acme', 'person:ada-sample'])(
  'the address can name %s',
  (node) => {
    expect(
      parse(`view=network&node=${encodeURIComponent(node)}`),
    ).toMatchObject({ state: { node }, dropped: [] });
  },
);

test.each([
  ['node', 'acme'],
  ['node', 'entity:'],
  ['node', 'entity:Not A Slug'],
  ['node', 'funder:nobody'],
  ['source', 'treasury'],
  ['link', 'award'],
  ['people', 'on'],
  ['until', '26'],
  ['until', '2026-05'],
  ['until', '1999'],
  ['undated', 'on'],
])('%s=%s is dropped with the notice', (key, value) => {
  const { state, dropped } = parse(
    `view=network&${key}=${encodeURIComponent(value)}`,
  );
  expect(dropped).toEqual([key]);
  expect(entityDirectoryQuery(state)).toBe('view=network');
});

test('only the network has these settings, and they go when the view changes', () => {
  expect(parse(everySetting.replace('network', 'table')).dropped).toEqual([
    'show',
    'node',
    'source',
    'link',
    'people',
    'until',
    'undated',
  ]);
  expect(
    entityDirectoryNavigation(everySetting, { view: undefined }).query,
  ).toBe('kind=company');
});

test('choosing a node can be undone with the Back button', () => {
  expect(
    entityDirectoryNavigation('view=network&until=2026', {
      node: 'funder:amaru',
    }),
  ).toEqual({
    query: 'view=network&node=funder%3Aamaru&until=2026',
    method: 'push',
  });
});
