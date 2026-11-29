import { expect, test } from 'vitest';
import {
  delegationDuration,
  delegatorsQuery,
  indexedAda,
  isEpoch,
  readDelegatorsSort,
  readDelegatorsState,
} from '@/lib/delegators';

test('reads shareable state, rejects invalid pages and preserves unrelated parameters', () => {
  expect(
    readDelegatorsState(new URLSearchParams('page=3&sort=epoch&order=asc')),
  ).toEqual({ page: 3, sort: 'epoch', order: 'asc' });
  for (const page of [
    '-1',
    '0',
    'NaN',
    'Infinity',
    '2.5',
    '9007199254740992',
  ]) {
    expect(
      readDelegatorsState(
        new URLSearchParams(`page=${page}&sort=bad&order=bad`),
      ),
    ).toEqual({ page: 1, sort: 'power', order: 'desc' });
  }
  expect(
    delegatorsQuery(new URLSearchParams('network=preview&page=7'), {
      page: 1,
      sort: 'power',
      order: 'desc',
    }),
  ).toBe('network=preview&page=1&sort=power&order=desc');
});

test('computes durations including zero and refuses unknown/future epochs', () => {
  expect([571, 593, 594].map((e) => delegationDuration(594, e))).toEqual([
    23, 1, 0,
  ]);
  for (const e of [null, undefined, 595, -1, NaN, 1.2])
    expect(delegationDuration(594, e)).toBeNull();
  expect(delegationDuration(null, 571)).toBeNull();
});

test('distinguishes zero from missing/invalid indexed ADA, including wire decimal strings', () => {
  expect(indexedAda('4218402.11')).toBe(4218402.11);
  expect(indexedAda('0')).toBe(0);
  for (const value of [null, '', ' ', 'bad', NaN, Infinity, -1])
    expect(indexedAda(value)).toBeNull();
});

test('parses only known combined sort choices', () => {
  expect(readDelegatorsSort('epoch-asc')).toEqual({
    sort: 'epoch',
    order: 'asc',
  });
  expect(readDelegatorsSort('power-desc')).toEqual({
    sort: 'power',
    order: 'desc',
  });
  for (const value of ['', 'power', 'epoch-up', 'name-asc', 'power-asc-x'])
    expect(readDelegatorsSort(value)).toBeNull();
});

test('accepts only non-negative integer epochs', () => {
  expect([0, 594].every(isEpoch)).toBe(true);
  for (const value of [null, undefined, -1, 1.5, NaN, Infinity])
    expect(isEpoch(value)).toBe(false);
});
