import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { useGetDRepDelegatorsQuery } from '@/hooks/useGetDRepDelegators';
import { getDRepDelegators } from '@/services/requests/getDRepDelegatorsList';
import type { Delegators } from '../../types/api';

vi.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (id: string) => `canonical-${id}`,
}));
vi.mock('@/services/requests/getDRepDelegatorsList', () => ({
  getDRepDelegators: vi.fn(),
}));
const request = vi.mocked(getDRepDelegators);
const page = (addresses: string[], nextCursor: string | null): Delegators => ({
  currentEpoch: 594,
  data: addresses.map((stakeAddress, i) => ({
    stakeAddress,
    votingPower: '1',
    delegationEpoch: 590 - i,
    txHash: String(i).padStart(64, '0'),
  })),
  stakeEpoch: 593,
  nextCursor,
  updatedAt: '2026-12-11T09:00:00.000Z',
  epoch: 594,
});
function setup(order: 'asc' | 'desc' = 'desc') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    ({ value }) => useGetDRepDelegatorsQuery('drep1test', value),
    { wrapper, initialProps: { value: order } },
  );
  return { client, view };
}

test('reads newest first and preserves gateway page boundaries when fetching by cursor', async () => {
  request
    .mockReset()
    .mockResolvedValueOnce(page(['stake1a', 'stake1b'], 'c2'))
    .mockResolvedValueOnce(page(['stake1c'], null));
  const { view, client } = setup();
  await waitFor(() =>
    expect(view.result.current.pages[0]?.data).toHaveLength(2),
  );
  expect(request).toHaveBeenCalledWith('canonical-drep1test', {
    order: 'desc',
    after: undefined,
  });
  expect(view.result.current.hasNextPage).toBe(true);
  expect(view.result.current.pages[0]?.stakeEpoch).toBe(593);
  expect(view.result.current.pages[0]?.currentEpoch).toBe(594);
  await act(async () => {
    await view.result.current.fetchNextPage();
  });
  expect(request).toHaveBeenLastCalledWith('canonical-drep1test', {
    order: 'desc',
    after: 'c2',
  });
  await waitFor(() =>
    expect(
      view.result.current.pages.map(({ data }) =>
        data.map((r) => r.stakeAddress),
      ),
    ).toEqual([['stake1a', 'stake1b'], ['stake1c']]),
  );
  expect(view.result.current.hasNextPage).toBe(false);
  view.unmount();
  client.clear();
});

test('each order is its own list starting from the first page', async () => {
  request.mockReset().mockResolvedValue(page(['stake1a'], null));
  const { view, client } = setup();
  await waitFor(() =>
    expect(view.result.current.pages[0]?.data).toHaveLength(1),
  );
  view.rerender({ value: 'asc' });
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith('canonical-drep1test', {
      order: 'asc',
      after: undefined,
    }),
  );
  expect(client.getQueryCache().getAll()).toHaveLength(2);
  view.unmount();
  client.clear();
});

test('surfaces a failed read and retries it', async () => {
  request
    .mockReset()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(page(['stake1a'], null));
  const { view, client } = setup();
  await waitFor(() => expect(view.result.current.isError).toBe(true));
  expect(view.result.current.pages).toEqual([]);
  await act(async () => {
    await view.result.current.refetch();
  });
  await waitFor(() =>
    expect(view.result.current.pages[0]?.data).toHaveLength(1),
  );
  view.unmount();
  client.clear();
});

test('a rejected cursor is reported as stale and restart reads from the start', async () => {
  const stale = new AxiosError('Bad Request', '400', undefined, undefined, {
    status: 400,
    statusText: 'Bad Request',
    data: {},
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
  request
    .mockReset()
    .mockResolvedValueOnce(page(['stake1a'], 'old'))
    .mockRejectedValueOnce(stale)
    .mockResolvedValueOnce(page(['stake1z'], null));
  const { view, client } = setup();
  await waitFor(() =>
    expect(view.result.current.pages[0]?.data).toHaveLength(1),
  );
  await act(async () => {
    await view.result.current.fetchNextPage();
  });
  await waitFor(() => expect(view.result.current.isStaleCursor).toBe(true));
  expect(view.result.current.pages).toHaveLength(1);
  await act(async () => {
    await view.result.current.restart();
  });
  await waitFor(() =>
    expect(
      view.result.current.pages[0]?.data.map((r) => r.stakeAddress),
    ).toEqual(['stake1z']),
  );
  expect(request).toHaveBeenLastCalledWith('canonical-drep1test', {
    order: 'desc',
    after: undefined,
  });
  expect(view.result.current.isStaleCursor).toBe(false);
  view.unmount();
  client.clear();
});
