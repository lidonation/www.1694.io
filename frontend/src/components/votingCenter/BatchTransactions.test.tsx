import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { CONFIGURED_NETWORK } from '@/constants';
import { checkVotingFees } from '@/lib/cardano/votingCenterFees';
import {
  readBatchReceipt,
  writeBatchReceipt,
  type BatchProgress,
} from '@/lib/votingCenterBatchReceipt';
import { batchProgressKey, useBatchProgress } from './BatchTransactions';

vi.mock('@/lib/cardano/votingCenterFees', () => ({ checkVotingFees: vi.fn() }));
const hash = 'a'.repeat(64);
const credential = 'drep-recovery';
const progress: BatchProgress = {
  witnesses: 1,
  groups: [{ hash, count: 1, outcome: 'timedOut' }],
};
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
  localStorage.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});
function mount(live = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  writeBatchReceipt(CONFIGURED_NETWORK, credential, progress);
  if (live) client.setQueryData(batchProgressKey(credential), progress);
  return renderHook(() => useBatchProgress(credential), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

test.each([false, true])(
  'keeps checking an uncertain receipt after timeout (live=%s)',
  async (live) => {
    vi.useFakeTimers();
    vi.mocked(checkVotingFees)
      .mockResolvedValueOnce({ txHash: hash, state: 'submitted' })
      .mockResolvedValue({
        txHash: hash,
        state: 'confirmed',
        block: { hash: 'b'.repeat(64) },
      });
    const { result } = mount(live);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(checkVotingFees).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    expect(result.current?.groups[0].outcome).toBe('confirmed');
    const calls = vi.mocked(checkVotingFees).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(checkVotingFees).toHaveBeenCalledTimes(calls);
  },
);

test('retains a recovered confirmation across reloads without extending receipt retention', async () => {
  vi.useFakeTimers();
  vi.mocked(checkVotingFees).mockResolvedValue({
    txHash: hash,
    state: 'confirmed',
    block: { hash: 'b'.repeat(64), height: 123 },
  });
  const started = Date.now();
  const { result } = mount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(result.current?.groups[0].outcome).toBe('confirmed');
  expect(readBatchReceipt(CONFIGURED_NETWORK, credential)?.groups[0]).toEqual({
    hash,
    count: 1,
    outcome: 'confirmed',
    block: { hash: 'b'.repeat(64), height: 123 },
  });
  expect(
    readBatchReceipt(
      CONFIGURED_NETWORK,
      credential,
      started + 24 * 60 * 60_000,
    ),
  ).toBeNull();
});
