import { expect, test } from 'vitest';
import { timelineIsStale, timelineMissingDetails } from '@/lib/timelineStates';
const now = Date.parse('2026-11-30T12:00:00Z');
test.each([
  [25, 1, true],
  [23, 2, true],
  [23, 1, false],
  [24, 1, false],
  [24, 2, true],
])('stale after %s hours and %s epochs is %s', (hours, behind, expected) => {
  expect(
    timelineIsStale(
      {
        updatedAt: new Date(now - hours * 3600000).toISOString(),
        epoch: 594 - behind,
        chainEpoch: 594,
      },
      now,
    ),
  ).toBe(expected);
});
test('unknown freshness is not manufactured or treated as fresh history', () => {
  expect(
    timelineIsStale({ updatedAt: null, epoch: null, chainEpoch: 594 }, now),
  ).toBe(false);
  expect(
    timelineIsStale({ updatedAt: 'bad', epoch: 592, chainEpoch: 594 }, now),
  ).toBe(true);
});
test('unknown delegation endpoints do not count as missing descriptive details', () => {
  expect(
    timelineMissingDetails([
      {
        epochNo: 594,
        items: [
          {
            id: 'd',
            type: 'delegation',
            from: { kind: 'unknown' },
            to: { kind: 'unknown' },
          },
        ],
      },
    ]),
  ).toBe(false);
});
