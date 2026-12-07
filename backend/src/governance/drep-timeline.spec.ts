import { describe, expect, it } from 'vitest';
import {
  parseTimelineCursor,
  selectTimelineEpochs,
  groupTimelineEntries,
} from './drep-timeline';
import { drepActivityQuerySchema } from '../drep/drep.schemas';

describe('timeline epoch contract', () => {
  it('defaults to twenty, caps the requested minimum, and strips reader identity', () => {
    expect(drepActivityQuerySchema.parse({})).toMatchObject({ minItems: 20 });
    expect(
      drepActivityQuerySchema.parse({
        minItems: '1000',
        stakeKey: 'owner',
        stakeKeyBech32: 'owner',
      }),
    ).toEqual({ minItems: 100, loadDirection: 'older' });
  });
  it.each([
    '',
    'undefined',
    'null',
    'abc',
    '-1',
    '5.5',
    '1e2',
    '1700000000000_older',
    '5_older_junk',
    ' 5',
    '99999999999999999999',
  ])(
    'rejects damaged cursor %j rather than showing latest activity',
    (cursor) => {
      expect(() => parseTimelineCursor(cursor, 609)).toThrow();
    },
  );
  it('accepts epochs and the existing epoch suffix, but rejects future epochs', () => {
    expect(parseTimelineCursor('596', 609)).toBe(596);
    expect(parseTimelineCursor('596_older', 609)).toBe(596);
    expect(parseTimelineCursor(undefined, 609)).toBe(609);
    expect(() => parseTimelineCursor('610', 609)).toThrow();
  });
  it('walks whole epochs to the minimum or either record edge', () => {
    const counts = [
      { epoch: 609, count: 3 },
      { epoch: 604, count: 30 },
      { epoch: 600, count: 5 },
    ];
    expect(selectTimelineEpochs(counts, 600, 609, 609, 'older', 20)).toEqual({
      start: 604,
      end: 609,
    });
    expect(selectTimelineEpochs(counts, 600, 609, 600, 'newer', 20)).toEqual({
      start: 600,
      end: 604,
    });
    expect(selectTimelineEpochs(counts, 600, 609, 599, 'older', 20)).toEqual({
      start: 600,
      end: 600,
    });
    expect(selectTimelineEpochs([], 600, 609, 609, 'older', 20)).toEqual({
      start: 600,
      end: 609,
    });
  });
  it('selects a minimal whole-epoch window in both directions across seeded sparse records', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const counts = Array.from({ length: 21 }, (_, epoch) => ({
        epoch,
        count: (epoch * seed) % 11,
      }));
      for (const direction of ['older', 'newer'] as const) {
        const range = selectTimelineEpochs(counts, 0, 20, 8, direction, 20);
        const total = counts
          .filter((row) => row.epoch >= range.start && row.epoch <= range.end)
          .reduce((sum, row) => sum + row.count, 0);
        const boundary = direction === 'older' ? range.start : range.end;
        if (boundary !== (direction === 'older' ? 0 : 20)) {
          expect(total).toBeGreaterThanOrEqual(20);
          expect(total - counts[boundary].count).toBeLessThan(20);
        }
      }
    }
  });
  it('orders timestamp offsets by instant rather than their displayed clock', () => {
    const groups = groupTimelineEntries(
      [
        {
          id: 'old',
          type: 'voting_activity',
          timestamp: '2026-01-01T12:00:00+02:00',
          epochNo: 609,
        },
        {
          id: 'new',
          type: 'voting_activity',
          timestamp: '2026-01-01T11:00:00Z',
          epochNo: 609,
        },
      ],
      609,
      609,
      [0, 432_000_000],
    );
    expect(groups[0].items.map((entry) => entry.id)).toEqual(['new', 'old']);
  });
  it('bundles a whole UTC day, preserves exact large amounts, and never invents missing stake', () => {
    const entry = (
      id: string,
      type: string,
      timestamp: string,
      total_stake: string | null,
    ) => ({ id, type, timestamp, epochNo: 609, total_stake });
    const groups = groupTimelineEntries(
      [
        entry('a', 'delegation', '2026-01-01T01:00:00Z', '9007199254740993'),
        entry('vote', 'voting_activity', '2026-01-01T02:00:00Z', null),
        entry('b', 'undelegation', '2026-01-01T03:00:00Z', '1'),
        entry('c', 'delegation', '2026-01-02T01:00:00Z', null),
      ],
      609,
      609,
      [0, 432_000_000],
    );
    const bundle = groups[0].items.find(
      (i) => i.type === 'bundled_delegations',
    );
    expect(bundle).toMatchObject({
      count: 2,
      joinedLovelace: '9007199254740993',
      leftLovelace: '1',
      netLovelace: '9007199254740992',
    });
    expect(groups[0].items).toHaveLength(3);
    expect(groups[0].items.find((i) => i.id === 'c')).toMatchObject({
      total_stake: null,
    });
  });
});
