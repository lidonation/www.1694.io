import { afterEach, expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { getAdaHolderCurrentDelegation } from '@/services/requests/getAdaHolderCurrentDelegation';

vi.mock('@/services/requests/getAdaHolderCurrentDelegation', () => ({
  getAdaHolderCurrentDelegation: vi.fn(),
}));
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
afterEach(() => {
  client.clear();
  vi.resetAllMocks();
});

test('switching wallets never reuses another wallet’s delegation, including after disconnect', async () => {
  vi.mocked(getAdaHolderCurrentDelegation).mockImplementation(async (key) => ({
    drep_view: `drep-for-${key}`,
    drep_raw: null,
    tx_hash: null,
    has_script: false,
  }));
  const { result, rerender } = renderHook(
    ({ stake }: { stake: string | undefined }) =>
      useGetAdaHolderCurrentDelegationQuery(stake),
    {
      initialProps: { stake: 'alice' as string | undefined },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() =>
    expect(result.current.currentDelegation?.drep_view).toBe('drep-for-alice'),
  );
  rerender({ stake: 'bob' });
  expect(result.current.currentDelegation).toBeUndefined();
  await waitFor(() =>
    expect(result.current.currentDelegation?.drep_view).toBe('drep-for-bob'),
  );
  rerender({ stake: undefined });
  expect(result.current.currentDelegation).toBeUndefined();
  expect(getAdaHolderCurrentDelegation).toHaveBeenCalledTimes(2);
});

test('invalidating the confirmed account refreshes its delegation without touching another account', async () => {
  const first = {
    drep_view: 'old',
    drep_raw: 'ab'.repeat(28),
    tx_hash: null,
    has_script: false,
  };
  const next = { ...first, drep_view: 'new', drep_raw: 'cd'.repeat(28) };
  vi.mocked(getAdaHolderCurrentDelegation)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(next);
  const other = [QUERY_KEYS.getAdaHolderCurrentDelegationKey, 'bob'];
  client.setQueryData(other, first);
  const { result } = renderHook(
    () => useGetAdaHolderCurrentDelegationQuery('alice'),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() =>
    expect(result.current.currentDelegation?.drep_view).toBe('old'),
  );
  await act(async () => {
    await client.invalidateQueries({
      queryKey: [QUERY_KEYS.getAdaHolderCurrentDelegationKey, 'alice'],
    });
  });
  await waitFor(() =>
    expect(result.current.currentDelegation?.drep_view).toBe('new'),
  );
  expect(client.getQueryData(other)).toEqual(first);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
});
