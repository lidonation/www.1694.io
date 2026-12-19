import { expect, test } from 'vitest';
import {
  countdown,
  formatCountdown,
  rankByClose,
  unvotedOpenRows,
  type OpenActionRow,
} from '@/lib/homeOpenActions';
import type { QueueAction } from '@/services/requests/votingCenter';

const now = Date.parse('2026-12-19T12:00:00Z');
const row = (id: string, closesAt: string | null): OpenActionRow => ({
  id,
  title: id,
  type: 'info',
  closesAt,
  epoch: 674,
});

test('ranks by close, soonest first, unknown closes last, at most five', () => {
  const ranked = rankByClose([
    row('later', '2026-12-25T00:00:00Z'),
    row('unknown', null),
    row('soonest', '2026-12-20T00:00:00Z'),
    row('mid', '2026-12-22T00:00:00Z'),
    row('far', '2027-01-10T00:00:00Z'),
    row('farther', '2027-02-10T00:00:00Z'),
  ]);
  expect(ranked.map((r) => r.id)).toEqual([
    'soonest',
    'mid',
    'later',
    'far',
    'farther',
  ]);
});

test('countdown only inside five days, never negative', () => {
  expect(countdown('2026-12-20T14:29:41Z', now)).toEqual({
    days: 1,
    hours: 2,
    minutes: 29,
    seconds: 41,
  });
  expect(countdown('2026-12-24T11:59:59Z', now)).not.toBeNull();
  expect(countdown('2026-12-24T12:00:00Z', now)).toBeNull();
  expect(countdown(null, now)).toBeNull();
  expect(countdown('not a date', now)).toBeNull();
  expect(countdown('2026-12-19T11:00:00Z', now)).toEqual({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
});

test('formats as d HH:MM:SS, dropping zero days', () => {
  expect(formatCountdown({ days: 1, hours: 6, minutes: 5, seconds: 9 })).toBe(
    '1d 06:05:09',
  );
  expect(formatCountdown({ days: 0, hours: 0, minutes: 0, seconds: 7 })).toBe(
    '00:00:07',
  );
});

test('the DRep view keeps only actions they have not voted on', () => {
  const action = (
    ref: string,
    status: QueueAction['status'],
    closesAt: string,
  ): QueueAction => ({
    action: `${ref.repeat(64)}#0`,
    title: ref,
    type: 'info',
    submittedAt: null,
    expiryEpoch: 675,
    closesAt,
    signals: {
      count: 0,
      yes: 0,
      no: 0,
      abstain: 0,
      lead: null,
      tooClose: false,
    },
    vote: null,
    status,
  });
  const rows = unvotedOpenRows([
    action('a', { kind: 'voted', vote: 'yes' }, '2026-12-20T00:00:00Z'),
    action('b', { kind: 'open' }, '2026-12-23T00:00:00Z'),
    action(
      'c',
      { kind: 'changed', vote: 'no', lean: 'yes' },
      '2026-12-20T00:00:00Z',
    ),
    action('d', { kind: 'open' }, '2026-12-21T00:00:00Z'),
  ]);
  expect(rows.map((r) => r.title)).toEqual(['d', 'b']);
  expect(rows[0].id).toMatch(/^gov_action1/);
});
