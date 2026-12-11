import { afterEach, describe, expect, test } from 'vitest';
import type { QueueAction } from '@/services/requests/votingCenter';
import {
  countByFilter,
  forgetDraft,
  lovelaceAsAda,
  orderQueue,
  queueStatus,
  readDraft,
  saveDraft,
  statusFilters,
  type QueueOrder,
} from './votingCenter';

const hash = (n: number) => n.toString(16).padStart(64, '0');
const row = (n: number, extra: Partial<QueueAction> = {}): QueueAction => ({
  action: `${hash(n)}#0`,
  title: `Action ${n}`,
  type: 'info',
  submittedAt: `2026-12-0${n}T00:00:00Z`,
  expiryEpoch: 600 + n,
  closesAt: null,
  signals: { count: 0, yes: 0, no: 0, abstain: 0, lead: null, tooClose: false },
  vote: null,
  status: { kind: 'open' },
  ...extra,
});

afterEach(() => localStorage.clear());

test('Drafting comes from the choice saved on this device; the chain decides Voted and Changed', () => {
  expect(queueStatus({ kind: 'open' }, null)).toEqual({ kind: 'notStarted' });
  expect(queueStatus({ kind: 'open' }, 'no')).toEqual({
    kind: 'drafting',
    choice: 'no',
  });
  expect(queueStatus({ kind: 'voted', vote: 'yes' }, 'no')).toEqual({
    kind: 'voted',
    vote: 'yes',
  });
  expect(
    queueStatus({ kind: 'changed', vote: 'no', lean: 'yes' }, null),
  ).toEqual({ kind: 'changed', vote: 'no', lean: 'yes' });
});

describe('device drafts', () => {
  test('are kept per DRep and action, and only hold a valid choice', () => {
    saveDraft('drep1a', `${hash(1)}#0`, 'abstain');
    expect(readDraft('drep1a', `${hash(1)}#0`)).toBe('abstain');
    expect(readDraft('drep1b', `${hash(1)}#0`)).toBeNull();
    expect(readDraft('drep1a', `${hash(2)}#0`)).toBeNull();
    localStorage.setItem(
      [...Array(localStorage.length).keys()]
        .map((i) => localStorage.key(i)!)
        .find((key) => key.includes('drep1a'))!,
      '"maybe"',
    );
    expect(readDraft('drep1a', `${hash(1)}#0`)).toBeNull();
    saveDraft('drep1a', `${hash(1)}#0`, 'yes');
    forgetDraft('drep1a', `${hash(1)}#0`);
    expect(readDraft('drep1a', `${hash(1)}#0`)).toBeNull();
  });
});

test('filters count to do, voted and changed', () => {
  const statuses = [
    { kind: 'notStarted' },
    { kind: 'drafting', choice: 'yes' },
    { kind: 'voted', vote: 'no' },
    { kind: 'changed', vote: 'no', lean: 'yes' },
  ] as const;
  expect(statusFilters).toEqual(['all', 'todo', 'voted', 'changed']);
  expect(countByFilter(statuses)).toEqual({
    all: 4,
    todo: 2,
    voted: 2,
    changed: 1,
  });
});

test.each<[QueueOrder, number[]]>([
  ['soonest', [1, 2, 3]],
  ['newest', [3, 2, 1]],
  ['signals', [2, 3, 1]],
])('orders the queue by %s', (order, expected) => {
  const rows = [
    row(1),
    row(2, { signals: { ...row(2).signals, count: 9 } }),
    row(3, { signals: { ...row(3).signals, count: 4 } }),
  ];
  expect(orderQueue(rows, order).map((r) => r.title)).toEqual(
    expected.map((n) => `Action ${n}`),
  );
});

test('lovelace converts to an exact ada decimal string', () => {
  expect(lovelaceAsAda('0')).toBe('0.000000');
  expect(lovelaceAsAda('18400000123456789')).toBe('18400000123.456789');
});
