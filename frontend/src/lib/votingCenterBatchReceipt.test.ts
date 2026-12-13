import { afterEach, expect, test, vi } from 'vitest';
import {
  readBatchReceipt,
  recoverBatchReceipt,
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
afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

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

test('keeps confirmed members when another member is still pending and the provider later fails', async () => {
  writeBatchReceipt('preview', 'drep1', {
    ...progress,
    groups: progress.groups.map((group) => ({ ...group, outcome: 'pending' })),
  });
  const read = vi.fn(async (txHash: string) => ({
    txHash,
    state: txHash === hash ? ('confirmed' as const) : ('submitted' as const),
    ...(txHash === hash ? { block } : {}),
  }));
  await recoverBatchReceipt('preview', 'drep1', read);
  read.mockRejectedValue(new Error('unavailable'));
  read.mockClear();
  const recovered = await recoverBatchReceipt('preview', 'drep1', read);
  expect(read).toHaveBeenCalledExactlyOnceWith(waiting);
  expect(recovered?.groups[0]).toMatchObject({ outcome: 'confirmed', block });
  expect(recovered?.groups[1].outcome).toBe('pending');
});

test.each(['replacement', 'same-batch-update', 'removal', 'expiry'] as const)(
  'does not overwrite a receipt after %s during a status request',
  async (change) => {
    vi.useFakeTimers();
    writeBatchReceipt('preview', 'drep1', progress);
    let resolve!: (value: { txHash: string; state: 'confirmed' }) => void;
    const recovery = recoverBatchReceipt(
      'preview',
      'drep1',
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const newer: BatchProgress = {
      witnesses: 2,
      groups:
        change === 'same-batch-update'
          ? progress.groups.map((group) => ({
              ...group,
              outcome: 'confirmed',
              block,
            }))
          : [{ hash: waiting, count: 1, outcome: 'pending' }],
    };
    if (change === 'expiry') vi.advanceTimersByTime(24 * 60 * 60_000);
    else if (change === 'removal') localStorage.clear();
    else writeBatchReceipt('preview', 'drep1', newer);
    resolve({ txHash: hash, state: 'confirmed' });
    const expected = change === 'expiry' || change === 'removal' ? null : newer;
    await expect(recovery).resolves.toEqual(expected);
    expect(readBatchReceipt('preview', 'drep1')).toEqual(expected);
  },
);

test('does not request status for a missing or invalid receipt', async () => {
  const read = vi.fn();
  await expect(
    recoverBatchReceipt('preview', 'missing', read),
  ).resolves.toBeNull();
  localStorage.setItem('1694.votingCenter.batch.v1:preview:invalid', '{');
  await expect(
    recoverBatchReceipt('preview', 'invalid', read),
  ).resolves.toBeNull();
  expect(read).not.toHaveBeenCalled();
});
