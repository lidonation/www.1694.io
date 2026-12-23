import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  landedVote,
  findReceipt,
  followed,
  pendingReceipt,
  readReceipts,
  saveReceipt,
  subscribeReceipts,
  updateReceipt,
  updateTransaction,
} from '@/lib/transactions/receipts';

const a = 'aa'.repeat(32);
const b = 'bb'.repeat(32);
const retirement = { kind: 'retirement', drepId: 'drep1x' } as const;
const save = (hash: string) =>
  saveReceipt({ subject: retirement, transactions: [{ hash }] });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 23) });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('a receipt survives a reload, newest first, and is found by any of its hashes', () => {
  save(a);
  saveReceipt({
    subject: { kind: 'batch', role: 'drep', credential: 'drep1x' },
    transactions: [{ hash: b }, { hash: 'cc'.repeat(32), unsent: 'held' }],
  });
  expect(readReceipts().map(({ subject }) => subject.kind)).toEqual([
    'batch',
    'retirement',
  ]);
  expect(findReceipt('cc'.repeat(32))?.subject.kind).toBe('batch');
  expect(readReceipts()).toBe(readReceipts());
});

test('changes reach subscribers and keep the other receipts', () => {
  save(a);
  save(b);
  const listener = vi.fn();
  const stop = subscribeReceipts(listener);
  updateTransaction(a, { handled: 'landed' });
  updateReceipt(b, { hidden: true });
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  expect(findReceipt(a)?.transactions[0].handled).toBe('landed');
  expect(findReceipt(b)?.hidden).toBe(true);
  expect(findReceipt(a)?.hidden).toBeUndefined();
});

test('blocked storage keeps the receipt in the open tab', () => {
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
  save(a);
  expect(findReceipt(a)).toBeDefined();
  set.mockRestore();
  save(b);
  expect(readReceipts()).toHaveLength(2);
});

test('damaged entries are dropped without losing the rest', () => {
  save(a);
  const key = localStorage.key(0)!;
  const saved = JSON.parse(localStorage.getItem(key)!) as unknown[];
  localStorage.setItem(key, JSON.stringify([{ nonsense: true }, ...saved]));
  expect(readReceipts()).toHaveLength(1);
  localStorage.setItem(key, 'not json');
  expect(readReceipts()).toHaveLength(0);
});

test('a finished or day-old receipt is no longer followed, and 30 days forgets it', () => {
  save(a);
  expect(followed(readReceipts())).toHaveLength(1);
  vi.advanceTimersByTime(24 * 60 * 60_000);
  expect(followed(readReceipts())).toHaveLength(0);
  vi.advanceTimersByTime(30 * 24 * 60 * 60_000);
  save(b);
  expect(readReceipts()).toHaveLength(1);
  updateReceipt(b, { doneAt: Date.now() - 10_000 });
  expect(followed(readReceipts())).toHaveLength(0);
});

test('only a transaction with no outcome yet blocks a second one', () => {
  save(a);
  const pending = () =>
    pendingReceipt(readReceipts(), ({ kind }) => kind === 'retirement');
  expect(pending()).toBeDefined();
  updateTransaction(a, { handled: 'landed' });
  expect(pending()).toBeUndefined();
});

test('a receipt that cannot be kept never looks like a failed send', () => {
  expect(() =>
    saveReceipt({
      subject: { kind: 'retirement', drepId: null as never },
      transactions: [{ hash: 'ab'.repeat(32) }],
    }),
  ).not.toThrow();
  expect(readReceipts()).toEqual([]);
});

test('a landed vote is found beside a newer one cast in another role', () => {
  const action = 'gov_action1';
  saveReceipt({
    transactions: [
      { hash: 'ab'.repeat(32), actions: [action], handled: 'landed' },
    ],
    subject: {
      kind: 'vote',
      action,
      title: 'Action',
      choice: 'yes',
      rationale: false,
      credential: 'drep1x',
    },
  });
  saveReceipt({
    transactions: [{ hash: 'cd'.repeat(32), actions: [action] }],
    subject: { kind: 'batch', role: 'spo', credential: 'pool1x' },
  });
  expect(
    landedVote(readReceipts(), 'drep1x', action, Date.now()),
  ).toMatchObject({ choice: 'yes' });
});
