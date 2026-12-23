import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  useTransactionViews,
  useWatchedTransaction,
} from '@/hooks/useTransactions';
import { saveReceipt } from '@/lib/transactions/receipts';
import type { ChainAnswer } from '@/lib/transactions/status';

const m = vi.hoisted(() => ({
  chain: vi.fn<(hash: string) => Promise<unknown>>(),
  fees: vi.fn<(hash: string) => Promise<unknown>>(),
}));
vi.mock('@/services/requests/getTransactionStatus', () => ({
  getTransactionStatus: m.chain,
}));
vi.mock('@/lib/cardano/votingCenterFees', () => ({ checkVotingFees: m.fees }));

const hash = 'ab'.repeat(32);
const missing: ChainAnswer = { state: 'not_found' };
const at = (confirmations: number): ChainAnswer => ({
  state: 'on_chain',
  block: { hash: 'cd'.repeat(32), height: 100, time: 1 },
  confirmations,
});
const useView = () =>
  useTransactionViews(useWatchedTransaction(hash).watched)[0];

function setup(views = 1) {
  const client = new QueryClient();
  return renderHook(
    () => {
      const first = useView();
      const second = useView();
      return views === 2 ? [first, second] : [first];
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}
// The extra tick lets React Query's batched notification reach the view.
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms + 1));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 23) });
  m.chain.mockResolvedValue(missing);
});
afterEach(() => vi.useRealTimers());

test('waiting, in a block, settled, then no more requests', async () => {
  const { result } = setup();
  await pass(0);
  expect(result.current[0].state).toBe('waiting');
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  expect(result.current[0]).toMatchObject({ state: 'block', confirmations: 1 });
  m.chain.mockResolvedValue(at(20));
  await pass(10_000);
  expect(result.current[0].state).toBe('settled');
  const calls = m.chain.mock.calls.length;
  await pass(120_000);
  expect(m.chain).toHaveBeenCalledTimes(calls);
});

test('two mounted views share each request', async () => {
  const { result } = setup(2);
  await pass(0);
  expect(m.chain).toHaveBeenCalledTimes(1);
  await pass(5_000);
  expect(m.chain).toHaveBeenCalledTimes(2);
  expect(result.current[0]).toEqual(result.current[1]);
});

test('an outage keeps the last known state and polling recovers from it', async () => {
  m.chain.mockResolvedValue(at(4));
  const { result } = setup();
  await pass(0);
  m.chain.mockRejectedValue(new Error('503'));
  await pass(10_000);
  expect(result.current[0]).toMatchObject({
    state: 'unknown',
    confirmations: 4,
  });
  m.chain.mockResolvedValue(at(9));
  await pass(30_000);
  expect(result.current[0]).toMatchObject({ state: 'block', confirmations: 9 });
});

test('a rollback returns to waiting', async () => {
  m.chain.mockResolvedValue(at(2));
  const { result } = setup();
  await pass(0);
  m.chain.mockResolvedValue(missing);
  await pass(10_000);
  expect(result.current[0].state).toBe('waiting');
});

const vote = {
  kind: 'vote',
  action: 'gov_action1',
  title: 'Action',
  choice: 'yes',
  rationale: false,
  credential: 'drep1x',
} as const;

test('the fee record settles a refusal, and only for a receipt that has one', async () => {
  setup();
  await pass(0);
  expect(m.fees).not.toHaveBeenCalled();
  saveReceipt({ subject: vote, fees: true, transactions: [{ hash }] });
  m.fees.mockResolvedValue({ txHash: hash, state: 'expired' });
  const { result } = setup();
  await pass(0);
  expect(result.current[0].state).toBe('refused');
});

test('without its session a silent chain is never read as a refusal', async () => {
  saveReceipt({ subject: vote, fees: true, transactions: [{ hash }] });
  m.fees.mockRejectedValue(
    new AxiosError('no', '401', undefined, null, { status: 401 } as never),
  );
  const { result } = setup();
  await pass(0);
  vi.setSystemTime(Date.now() + 6 * 60_000);
  await pass(5_000);
  expect(result.current[0].state).toBe('slow');
  expect(m.fees).toHaveBeenCalledTimes(1);
});

test('a held transaction is lost in time even when nothing is polled', async () => {
  saveReceipt({
    subject: { kind: 'batch', role: 'drep', credential: 'drep1x' },
    fees: true,
    transactions: [
      { hash, handled: 'refused' },
      { hash: 'ef'.repeat(32), unsent: 'held' },
    ],
  });
  const client = new QueryClient();
  const { result } = renderHook(
    () => useTransactionViews(useWatchedTransaction(hash).watched),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await pass(5 * 60_000);
  expect(result.current[1].state).toBe('held');
  await pass(2 * 60_000);
  expect(result.current[1].state).toBe('dropped');
  expect(m.chain).not.toHaveBeenCalled();
});

test('retrying an outage does not flicker back to a first check', async () => {
  m.chain.mockRejectedValue(new Error('503'));
  const { result } = setup();
  await pass(0);
  expect(result.current[0].state).toBe('unknown');
  m.chain.mockReturnValue(new Promise(() => undefined));
  await pass(30_000);
  expect(m.chain).toHaveBeenCalledTimes(2);
  expect(result.current[0].state).toBe('unknown');
});
