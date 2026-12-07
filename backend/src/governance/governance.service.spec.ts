import { describe, expect, it } from 'vitest';
import {
  groupTimelineEntries,
  parseTimelineCursor,
  selectTimelineEpochs,
} from './drep-timeline';

describe('Governance timeline grouping regression', () => {
  it('groups votes and same-day delegations without a hard-coded four-epoch cutoff', () => {
    const events = [
      {
        id: '1',
        type: 'voting_activity',
        timestamp: '2026-01-26T10:00:00Z',
        epochNo: 609,
      },
      {
        id: '2',
        type: 'delegation',
        timestamp: '2026-01-25T15:00:00Z',
        epochNo: 609,
      },
      {
        id: '3',
        type: 'delegation',
        timestamp: '2026-01-25T15:30:00Z',
        epochNo: 609,
      },
      {
        id: '4',
        type: 'voting_activity',
        timestamp: '2025-10-20T10:00:00Z',
        epochNo: 590,
      },
    ];
    const range = selectTimelineEpochs(
      [
        { epoch: 609, count: 3 },
        { epoch: 590, count: 1 },
      ],
      590,
      609,
      609,
      'older',
      20,
    );
    const groups = groupTimelineEntries(
      events,
      range.start,
      range.end,
      [0, 432_000_000],
    );
    expect(groups).toHaveLength(20);
    expect(groups[0].items).toHaveLength(2);
    expect(
      groups[0].items.find((entry) => entry.type === 'bundled_delegations'),
    ).toMatchObject({ count: 2 });
    expect(groups.at(-1)?.items[0].id).toBe('4');
  });
  it('only an absent cursor defaults to the latest epoch', () => {
    expect(parseTimelineCursor(undefined, 609)).toBe(609);
    expect(() => parseTimelineCursor('', 609)).toThrow();
    expect(() => parseTimelineCursor('1700000000000_older', 609)).toThrow();
  });
});
