import { expect, test } from 'vitest';
import {
  mergePulseEpochs,
  mergePulseItems,
  pulseFilters,
  pulsePosition,
} from '@/lib/pulse';
import type { ActivityItem } from '../../../types/activity';
const item = (id: string, time: string, extra = {}): ActivityItem => ({
  id,
  time,
  kind: 'note',
  cursor: id,
  timestamp: '2026-12-01T10:00:00Z',
  epoch: 594,
  drep: null,
  ...extra,
});
test('joins both directions without duplicate events and replaces changed groups in stable order', () => {
  const a = item('day', '1', { kind: 'delegation_group', count: 1 });
  const merged = mergePulseItems(
    [a, item('two', '2')],
    [item('three', '3'), { ...a, count: 3 }],
  );
  expect(merged.map((x) => x.id)).toEqual(['three', 'two', 'day']);
  expect(merged.at(-1)?.count).toBe(3);
  expect(mergePulseItems(merged, merged)).toEqual(merged);
});
test('keeps full microsecond ordering beyond JS safe integer precision', () => {
  expect(
    mergePulseItems(
      [],
      [item('a', '999999999999999998'), item('b', '999999999999999999')],
    ).map((x) => x.id),
  ).toEqual(['b', 'a']);
});
test('normalizes known filters and ignores unknown values without losing valid ones', () => {
  expect(
    pulseFilters(
      new URLSearchParams('category=wat&type=wrong&drep=%3Cscript%3E'),
    ),
  ).toEqual({});
  expect(
    pulseFilters(new URLSearchParams('category=d,va&action=abc%230&at=x')),
  ).toEqual({ category: 'va', action: 'abc#0' });
});
test('ignores malformed anchors and accepts versioned bounded opaque cursors', () => {
  const at = btoa(
    JSON.stringify({
      v: 1,
      scope: 'grouped:all',
      position: { time: '1', kind: 'note', id: 'a' },
    }),
  ).replace(/=/g, '');
  expect(pulsePosition(at)).toBe(at);
  for (const bad of ['', 'nope', 'x'.repeat(769), btoa('{}')])
    expect(pulsePosition(bad)).toBeUndefined();
});
test('later epoch summaries replace earlier ones without reordering', () => {
  const summary = (epoch: number, count: number) => ({
    epoch,
    start: '2026-11-30T00:00:00Z',
    end: '2026-12-05T00:00:00Z',
    count,
  });
  expect(
    mergePulseEpochs(
      [summary(594, 1), summary(593, 9)],
      [summary(594, 4), summary(592, 2)],
    ).map((e) => [e.epoch, e.count]),
  ).toEqual([
    [594, 4],
    [593, 9],
    [592, 2],
  ]);
  expect(mergePulseEpochs(undefined, undefined)).toEqual([]);
});
