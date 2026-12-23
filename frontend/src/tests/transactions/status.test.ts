import { expect, test } from 'vitest';
import {
  HELD_FOR_MS,
  nextReading,
  SLOW_AFTER_MS,
  summarize,
  transactionView,
  type ChainAnswer,
  type Reading,
  type TransactionView,
} from '@/lib/transactions/status';

const hash = 'ab'.repeat(32);
const missing: ChainAnswer = { state: 'not_found' };
const at = (confirmations: number): ChainAnswer => ({
  state: 'on_chain',
  block: { hash: 'cd'.repeat(32), height: 100, time: 1 },
  confirmations,
});
const read = (answer: ChainAnswer, waited = 0): Reading => ({
  answer,
  missingSince: 1_000,
  checkedAt: 1_000 + waited,
});
const view = (
  reading?: Reading,
  extra: Partial<Parameters<typeof transactionView>[1]> = {},
) =>
  transactionView(
    { hash },
    { reading, failed: false, refused: false, now: 1_000, ...extra },
  );

test.each([
  ['nothing read yet', undefined, {}, 'checking'],
  ['not in a block', read(missing), {}, 'waiting'],
  ['just under 5 minutes', read(missing, SLOW_AFTER_MS - 1), {}, 'waiting'],
  ['5 minutes', read(missing, SLOW_AFTER_MS), {}, 'slow'],
  ['the first block', read(at(1)), {}, 'block'],
  ['19 confirmations', read(at(19)), {}, 'block'],
  ['20 confirmations', read(at(20)), {}, 'settled'],
  ['an outage before any answer', undefined, { failed: true }, 'unknown'],
  ['an outage while waiting', read(missing), { failed: true }, 'unknown'],
  ['an outage once settled', read(at(20)), { failed: true }, 'settled'],
  ['a refusal', read(missing), { refused: true }, 'refused'],
  ['a refusal the chain contradicts', read(at(2)), { refused: true }, 'block'],
] as const)('%s', (_, reading, extra, state) => {
  expect(view(reading, extra).state).toBe(state);
});

test('an outage keeps the last known block and count', () => {
  expect(view(read(at(7)), { failed: true })).toMatchObject({
    state: 'unknown',
    confirmations: 7,
    block: { height: 100 },
  });
});

test('a rollback goes back to waiting, however long ago it was sent', () => {
  const sentAt = 1_000;
  const now = sentAt + 2 * SLOW_AFTER_MS;
  const landed = nextReading(undefined, at(3), sentAt, now - 1);
  expect(view(nextReading(landed, missing, sentAt, now)).state).toBe('waiting');
});

const row = (
  state: TransactionView['state'],
  confirmations = 0,
): TransactionView => ({ hash: state, state, confirmations });

test('a batch follows its least advanced transaction and names the lost one', () => {
  const summary = summarize([
    row('settled', 20),
    row('waiting'),
    row('refused'),
  ]);
  expect(summary).toMatchObject({ state: 'waiting', final: false });
  expect(summary.lost.map(({ hash }) => hash)).toEqual(['refused']);
});

test.each([
  [[row('block', 4), row('block', 2)], 'block', 2, false],
  [[row('settled', 20), row('held')], 'waiting', 0, false],
  [[row('settled', 20), row('dropped')], 'settled', 20, true],
  [[row('refused'), row('dropped')], 'refused', 0, true],
] as const)('summary %#', (views, state, confirmations, final) => {
  expect(summarize([...views])).toMatchObject({ state, confirmations, final });
});

test('the fee service alone never refuses a transaction the chain was not asked about', () => {
  expect(view(undefined, { refused: true }).state).toBe('checking');
  expect(view(undefined, { refused: true, failed: true }).state).toBe(
    'unknown',
  );
});

test('a held transaction outlasts the sending limit before it counts as lost', () => {
  const held = (waited: number) =>
    transactionView(
      { hash, unsent: 'held' },
      { failed: false, refused: false, sentAt: 1_000, now: 1_000 + waited },
    ).state;
  expect(held(HELD_FOR_MS + 30_000)).toBe('held');
  expect(held(HELD_FOR_MS + 60_001)).toBe('dropped');
});
