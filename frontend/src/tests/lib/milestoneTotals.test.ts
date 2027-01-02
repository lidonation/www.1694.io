import { expect, test } from 'vitest';
import { er0004a, trackedDistributions } from '@/dev/fixtures/treasuryTracking';
import {
  firstCriterion,
  milestoneTotals,
  sumAmounts,
  weekOf,
  weekStarts,
} from '@/lib/milestoneTotals';
import { milestoneRows } from '@/lib/treasuryTracking';

const summary = (rows: Parameters<typeof milestoneRows>[0]) =>
  milestoneTotals(milestoneRows(rows)).map(({ currency, parts }) => ({
    currency,
    parts: parts.map(({ part, count, amounts }) => [
      part,
      count,
      ...amounts.map(({ asset, amount }) => `${amount} ${asset}`),
    ]),
  }));

test('a replaced milestone is in no total, and a cancelled one is on its own', () => {
  expect(summary(er0004a)).toEqual([
    {
      currency: 'ADA',
      parts: [
        ['paid', 5, '290000 ADA'],
        ['cancelled', 9, '60000 ADA'],
      ],
    },
  ]);
});

test('a milestone that pays in two currencies counts once, with both amounts', () => {
  const [{ milestones }] = trackedDistributions.stablecoin.contracts;
  expect(summary(milestones!)).toEqual([
    {
      currency: 'USDM',
      parts: [
        ['paid', 1, '18474.4974 USDM', '1.18956 ADA'],
        ['paused', 1, '18474.4974 USDM', '1.18956 ADA'],
        ['unpaid', 2, '36948.9948 USDM', '2.37912 ADA'],
      ],
    },
  ]);
  const shares = milestoneTotals(milestoneRows(milestones!))[0].parts.map(
    ({ share }) => share,
  );
  expect(shares).toEqual([25, 25, 50]);
});

test('milestones paid in different currencies get a bar each, never one sum', () => {
  const [ada, ...rest] = er0004a;
  expect(
    summary([ada, { ...rest[0], state: 'paid', asset: 'USDCx' }]).map(
      ({ currency }) => currency,
    ),
  ).toEqual(['ADA', 'USDCx']);
});

test('amounts are added exactly', () => {
  expect(sumAmounts(['0.1', '0.2'])).toBe('0.3');
  expect(sumAmounts(['9007199254740993', '0.000001'])).toBe(
    '9007199254740993.000001',
  );
  expect(sumAmounts(['1.50', '2.50'])).toBe('4');
  expect(sumAmounts([])).toBe('0');
});

test.each([
  [null, null],
  [' \n ', null],
  ['1. Release candidate\n2. Report', 'Release candidate'],
  ['- Public testnet', 'Public testnet'],
  ['2026 roadmap', '2026 roadmap'],
  [`${'word '.repeat(30)}end`, `${'word '.repeat(18).trim()}…`],
  ['x'.repeat(100), `${'x'.repeat(90)}…`],
])('the name of %j is %j', (criteria, name) => {
  expect(firstCriterion(criteria)).toBe(name);
});

test('weeks start on Monday in UTC', () => {
  expect(weekOf('2026-05-31T23:59:59Z')).toBe('2026-05-25');
  expect(weekOf('2026-06-01T00:00:00Z')).toBe('2026-06-01');
  expect(weekStarts('2026-12-28', 2)).toEqual(['2026-12-28', '2027-01-04']);
});
