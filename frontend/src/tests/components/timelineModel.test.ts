import { describe, expect, test } from 'vitest';
import {
  timelineCategories,
  toggleTimelineCategory,
  groupEmptyEpochs,
  timelineEventCount,
  orderedBundleMembers,
} from '@/lib/timeline';

describe('Timeline URL and event model', () => {
  test('normalizes unknown, duplicate and empty chips without creating a none state', () => {
    const all = ['va', 'd', 'n', 'p', 'b'];
    expect(timelineCategories(null)).toEqual(all);
    expect(timelineCategories('bad,va,va')).toEqual(['va']);
    expect(timelineCategories('bad')).toEqual(all);
    expect(timelineCategories('b,p')).toEqual(['p', 'b']);
    expect(toggleTimelineCategory(['va'], 'va')).toEqual(all);
    expect(toggleTimelineCategory(['n', 'va'], 'd')).toEqual(['va', 'd', 'n']);
  });
  test('counts bundle members, not cards, and collapses only consecutive empty epochs', () => {
    const epochs = [9, 8, 7, 5, 4].map((epochNo) => ({
      epochNo,
      items:
        epochNo === 9
          ? [
              { id: 'bundle', type: 'bundled_delegations', count: 14 },
              { id: 'vote' },
            ]
          : [],
    }));
    expect(timelineEventCount(epochs[0].items)).toBe(15);
    expect(
      groupEmptyEpochs(epochs).map((x) => [x.epochNo, x.emptyThrough]),
    ).toEqual([
      [9, undefined],
      [8, 7],
      [5, 4],
    ]);
  });
  test('sorts exact large historical amounts by magnitude without mutating or losing missing values', () => {
    const items = [
      { id: 'a', total_stake: '9007199254740993' },
      { id: 'b', deltaLovelace: '-9007199254740994' },
      { id: 'c', total_stake: null },
    ];
    expect(orderedBundleMembers(items).map((x) => x.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(items[0].id).toBe('a');
  });
});
