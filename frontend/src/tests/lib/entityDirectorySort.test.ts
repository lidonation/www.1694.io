import { expect, test } from 'vitest';
import {
  entityDirectoryNavigation,
  entityDirectoryQuery,
  parseEntityDirectory,
  entityDirectorySort,
} from '@/lib/entityDirectory';

test('sort round-trips through the URL and largest Awarded stays the unwritten default', () => {
  expect(parseEntityDirectory(new URLSearchParams('sort=name')).state).toEqual({
    q: '',
    page: 1,
    sort: 'name',
  });
  expect(
    parseEntityDirectory(new URLSearchParams('sort=awarded')).dropped,
  ).toEqual(['sort']);
  expect(entityDirectorySort({ q: '', page: 1 })).toBe('awarded');
  expect(
    parseEntityDirectory(new URLSearchParams('sort=money')).dropped,
  ).toEqual(['sort']);
  expect(entityDirectoryQuery({ q: '', page: 1, sort: 'proposals' })).toBe(
    'sort=proposals',
  );
  expect(entityDirectoryQuery({ q: '', page: 1 })).toBe('');
});

test('changing the sort returns to page one', () => {
  expect(entityDirectoryNavigation('page=3', { sort: 'name' }).query).toBe(
    'sort=name',
  );
});
