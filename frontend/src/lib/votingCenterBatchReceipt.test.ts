import { afterEach, expect, test, vi } from 'vitest';
import {
  readBatchReceipt,
  refreshBatchReceipt,
  writeBatchReceipt,
  type BatchProgress,
} from './votingCenterBatchReceipt';

const hash = 'a'.repeat(64);
const waiting = 'b'.repeat(64);
const block = { hash: 'c'.repeat(64), height: 123 };
const progress: BatchProgress = {
  witnesses: 2,
  groups: [
    { hash, count: 5, outcome: 'pending' },
    { hash: waiting, count: 3, outcome: 'held' },
  ],
};
afterEach(() => localStorage.clear());

test('recovers only the correct credential and network and checks only possibly sent transactions', async () => {
  writeBatchReceipt('preview', 'drep1', progress);
  expect(readBatchReceipt('mainnet', 'drep1')).toBeNull();
  expect(readBatchReceipt('preview', 'drep2')).toBeNull();
  const saved = readBatchReceipt('preview', 'drep1')!;
  expect(saved.groups[1].outcome).toBe('notSent');
  const read = vi.fn(async () => ({
    txHash: hash,
    state: 'confirmed' as const,
    block,
  }));
  const refreshed = await refreshBatchReceipt(saved, read);
  expect(read).toHaveBeenCalledExactlyOnceWith(hash);
  expect(refreshed.groups[0]).toEqual({
    hash,
    count: 5,
    outcome: 'confirmed',
    block,
  });
});

test('preserves uncertainty on an unavailable or mismatched status and expires local metadata', async () => {
  writeBatchReceipt('preview', 'drep1', progress);
  await expect(
    refreshBatchReceipt(progress, async () => {
      throw Error('unavailable');
    }),
  ).resolves.toEqual(progress);
  await expect(
    refreshBatchReceipt(progress, async () => ({
      txHash: waiting,
      state: 'confirmed',
      block,
    })),
  ).resolves.toEqual(progress);
  expect(
    readBatchReceipt('preview', 'drep1', Date.now() + 24 * 60 * 60_000),
  ).toBeNull();
  expect(localStorage.length).toBe(0);
});
