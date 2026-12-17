import { expect, test } from 'vitest';
import {
  entityDirectoryNavigation,
  entityDirectoryQuery,
  parseEntityDirectory,
} from '@/lib/entityDirectory';

test('sort round-trips through the URL and name stays the unwritten default', () => {
  expect(
    parseEntityDirectory(new URLSearchParams('sort=awarded')).state,
  ).toEqual({ q: '', page: 1, sort: 'awarded' });
  expect(
    parseEntityDirectory(new URLSearchParams('sort=money')).dropped,
  ).toEqual(['sort']);
  expect(entityDirectoryQuery({ q: '', page: 1, sort: 'proposals' })).toBe(
    'sort=proposals',
  );
  expect(entityDirectoryQuery({ q: '', page: 1 })).toBe('');
});

test('changing the sort returns to page one', () => {
  expect(entityDirectoryNavigation('page=3', { sort: 'awarded' }).query).toBe(
    'sort=awarded',
  );
});
