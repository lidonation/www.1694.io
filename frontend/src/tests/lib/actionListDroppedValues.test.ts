import { expect, test } from 'vitest';
import { actionListDroppedValues } from '@/lib/actionListDroppedValues';
import {
  parseActionListParams,
  writeActionListParams,
} from '@/lib/governanceActionParams';

test('dropped values include duplicates and unknown keys, never lose valid filters and normalize idempotently', () => {
  for (const value of [
    'banana',
    '<script>alert(1)</script>',
    '0',
    'a'.repeat(513),
    '基金 & +',
    '',
    'voting\u0000',
  ]) {
    const input = {
      status: value,
      type: 'info',
      q: 'Ada & +',
      sort: 'newest',
      page: '2',
      tracking: ['x', 'y'],
    };
    const { state, dropped } = parseActionListParams(input);
    expect(actionListDroppedValues(input, dropped)).toContain(
      `status=${value.slice(0, 160)}`,
    );
    expect(dropped).toContain('tracking');
    expect(
      actionListDroppedValues(input, dropped).some((value) =>
        value.startsWith('tracking='),
      ),
    ).toBe(false);
    expect(state.type).toBe('info');
    const canonical = writeActionListParams(state).toString();
    const again = parseActionListParams(new URLSearchParams(canonical));
    expect(again.dropped).toEqual([]);
    expect(writeActionListParams(again.state).toString()).toBe(canonical);
  }
  expect(
    actionListDroppedValues({ status: ['voting', 'enacted'] }, ['status']),
  ).toEqual(['status=voting, enacted']);
});

test('only list filters are named; tracking keys are dropped silently and values never split a character', () => {
  const input = { utm_source: 'x', fbclid: 'y', sort: 'banana' };
  const { dropped } = parseActionListParams(input);
  expect(dropped).toEqual(['utm_source', 'fbclid', 'sort']);
  expect(actionListDroppedValues(input, dropped)).toEqual(['sort=banana']);
  const emoji = '😀'.repeat(200);
  expect(actionListDroppedValues({ q: emoji }, ['q'])).toEqual([
    `q=${'😀'.repeat(160)}`,
  ]);
});
