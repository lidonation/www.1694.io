import { expect, test } from 'vitest';
import {
  parseEntityDirectory,
  entityDirectoryQuery,
  entityDirectoryNavigation,
  entityKinds,
} from '@/lib/entityDirectory';

test('reads every parameter and round-trips unicode names', () => {
  const parsed = parseEntityDirectory(
    new URLSearchParams(
      'q=%20Kijani%20%26%20日本%20&kind=company&profile=claimed&page=3',
    ),
  );
  expect(parsed).toEqual({
    state: { q: 'Kijani & 日本', kind: 'company', profile: 'claimed', page: 3 },
    dropped: [],
  });
  expect(
    parseEntityDirectory(
      new URLSearchParams(entityDirectoryQuery(parsed.state)),
    ),
  ).toEqual(parsed);
});
test.each(entityKinds)('supports backend kind %s', (kind) => {
  expect(parseEntityDirectory(new URLSearchParams({ kind })).state.kind).toBe(
    kind,
  );
});
test('drops and reports invalid values, unknown keys and duplicate values', () => {
  const parsed = parseEntityDirectory(
    new URLSearchParams(
      'q=one&q=two&kind=bogus&profile=verified&page=1.2&unknown=x',
    ),
  );
  expect(parsed.state).toEqual({ q: 'one', page: 1 });
  expect(parsed.dropped).toEqual(['q', 'kind', 'profile', 'page', 'unknown']);
});
test.each([
  '0',
  '-1',
  'NaN',
  'Infinity',
  '1e2',
  '1.5',
  '0x10',
  '9007199254740991',
  '',
])('rejects unusable page %s', (page) => {
  expect(parseEntityDirectory(new URLSearchParams({ page })).dropped).toEqual([
    'page',
  ]);
});
test('limits search to backend length and reports it', () => {
  expect(
    parseEntityDirectory(new URLSearchParams({ q: 'a'.repeat(513) })),
  ).toEqual({ state: { q: '', page: 1 }, dropped: ['q'] });
});
test('omits empty defaults and page one', () => {
  expect(entityDirectoryQuery({ q: '', page: 1 })).toBe('');
  expect(entityDirectoryQuery({ q: '  Kijani ', page: 1 })).toBe('q=Kijani');
});
test('search replaces, filters push, discovery resets page, paging keeps filters', () => {
  const current = 'q=old&kind=dao&profile=unclaimed&page=4';
  expect(entityDirectoryNavigation(current, { q: 'new' })).toEqual({
    query: 'q=new&kind=dao&profile=unclaimed',
    method: 'replace',
  });
  expect(entityDirectoryNavigation(current, { kind: 'company' })).toEqual({
    query: 'q=old&kind=company&profile=unclaimed',
    method: 'push',
  });
  expect(entityDirectoryNavigation(current, { profile: undefined })).toEqual({
    query: 'q=old&kind=dao',
    method: 'push',
  });
  expect(entityDirectoryNavigation(current, { page: 2 })).toEqual({
    query: 'q=old&kind=dao&profile=unclaimed&page=2',
    method: 'push',
  });
});

test('canonical cleanup replaces the address and still reports ignored values', async () => {
  const { entityDirectoryLocation } = await import('@/lib/entityDirectory');
  expect(entityDirectoryLocation('kind=unknown&page=1')).toEqual({
    state: { q: '', page: 1 },
    dropped: ['kind'],
    correction: { query: '', method: 'replace' },
  });
  expect(
    entityDirectoryLocation('q=Kijani&kind=company').correction,
  ).toBeNull();
});

test('cleanup accepts location.search and ignores encoding-only differences', async () => {
  const { entityDirectoryLocation } = await import('@/lib/entityDirectory');
  expect(
    entityDirectoryLocation('?q=Kijani&kind=company').correction,
  ).toBeNull();
  expect(entityDirectoryLocation('q=Kijani%20Labs').correction).toBeNull();
  expect(entityDirectoryLocation('?page=1').correction).toEqual({
    query: '',
    method: 'replace',
  });
});
test('writes only values the parser accepts', () => {
  const long = entityDirectoryNavigation('', { q: `${'a'.repeat(600)}` });
  const written = parseEntityDirectory(new URLSearchParams(long.query));
  expect(written.dropped).toEqual([]);
  expect(written.state.q).toHaveLength(512);
  expect(entityDirectoryQuery({ q: '', page: 0 })).toBe('');
  expect(entityDirectoryQuery({ q: '', page: 2.5 })).toBe('');
  expect(entityDirectoryQuery({ q: '', page: Number.MAX_SAFE_INTEGER })).toBe(
    '',
  );
});
