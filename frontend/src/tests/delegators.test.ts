import { expect, test } from 'vitest';
import {
  delegationDuration,
  delegatorsQuery,
  isEpoch,
  readDelegatorsOrder,
} from '@/lib/delegators';

test('reads the order, newest first unless asked otherwise', () => {
  expect(readDelegatorsOrder(new URLSearchParams('order=asc'))).toBe('asc');
  for (const query of ['', 'order=desc', 'order=bad', 'sort=power&page=3'])
    expect(readDelegatorsOrder(new URLSearchParams(query))).toBe('desc');
});

test('writes the order, drops retired page and sort state and keeps the rest', () => {
  expect(
    delegatorsQuery(
      new URLSearchParams('network=preview&page=7&sort=power&order=desc'),
      'asc',
    ),
  ).toBe('order=asc&network=preview');
  expect(delegatorsQuery(new URLSearchParams(''), 'desc')).toBe('order=desc');
});

test('computes durations including zero and refuses unknown/future epochs', () => {
  expect([571, 593, 594].map((e) => delegationDuration(594, e))).toEqual([
    23, 1, 0,
  ]);
  for (const e of [null, undefined, 595, -1, NaN, 1.2])
    expect(delegationDuration(594, e)).toBeNull();
  expect(delegationDuration(null, 571)).toBeNull();
});

test('accepts only non-negative integer epochs', () => {
  expect([0, 594].every(isEpoch)).toBe(true);
  for (const value of [null, undefined, -1, 1.5, NaN, Infinity])
    expect(isEpoch(value)).toBe(false);
});
