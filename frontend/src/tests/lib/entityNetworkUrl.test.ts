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
