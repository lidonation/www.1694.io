import { expect, test } from 'vitest';
import { votesFreshness } from '@/lib/votesFreshness';
import { votesPage } from './fixtures/votes';
const now = Date.parse('2026-11-30T10:00:00Z');
test.each([
  ['2026-11-29T10:00:00Z', 600, 600, 'current'],
  ['2026-11-29T09:59:59Z', 600, 600, 'stale'],
  ['2026-11-30T10:00:00Z', 598, 600, 'stale'],
  ['2026-11-30T10:00:00Z', 599, 600, 'current'],
  [null, 600, 600, 'unknown'],
  ['invalid', 600, 600, 'unknown'],
  ['2026-12-01T10:00:00Z', 600, 600, 'unknown'],
  ['2026-11-30T10:05:00Z', 600, 600, 'current'],
  ['2026-11-30T10:05:01Z', 600, 600, 'unknown'],
  ['2026-11-30T10:00:00Z', null, 600, 'unknown'],
  [null, 598, 600, 'stale'],
  ['2026-11-28T10:00:00Z', null, null, 'stale'],
] as const)(
  'provenance %s/%s/%s is %s',
  (updatedAt, epoch, chainEpoch, status) => {
    expect(
      votesFreshness({ ...votesPage(), updatedAt, epoch, chainEpoch }, now),
    ).toBe(status);
  },
);
