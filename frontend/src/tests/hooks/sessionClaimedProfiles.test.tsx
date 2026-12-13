import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

function Wrapper({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

test('loads claimed profiles using the authenticated session even without a DRep ID', async () => {
  get.mockResolvedValue({ data: [{ claimedDRepBech32: 'drep-one' }] });
  const { result } = renderHook(
    () => useGetVoterClaimedProfilesQuery(undefined, 'stake-one'),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.claimedProfiles).toHaveLength(1));
  expect(get).toHaveBeenCalledWith('/dreps/my-claimed-profiles');
});

test('does not fall back to public claims when the session lookup fails', async () => {
  get.mockReset();
  get.mockRejectedValue(new Error('offline'));
  const { result } = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.fetchError).toBeTruthy());
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith('/dreps/my-claimed-profiles');
});

test('new owner-card observers reuse session claims without a refetch/remount loop', async () => {
  get.mockReset();
  get.mockResolvedValue({ data: [{ claimedDRepBech32: 'drep-one' }] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const shared = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const first = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper: shared },
  );
  await waitFor(() =>
    expect(first.result.current.claimedProfiles).toHaveLength(1),
  );
  const card = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper: shared },
  );
  expect(card.result.current.isClaimedProfilesFetching).toBe(false);
  expect(get).toHaveBeenCalledTimes(1);
  let finish!: (value: { data: unknown[] }) => void;
  get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  act(() => {
    void first.result.current.refetch();
  });
  await waitFor(() =>
    expect(card.result.current.isClaimedProfilesFetching).toBe(true),
  );
  finish({ data: [] });
  await waitFor(() => expect(card.result.current.claimedProfiles).toEqual([]));
  expect(get).toHaveBeenCalledTimes(2);
  card.unmount();
  first.unmount();
  client.clear();
});

test('a different session never inherits the previous session claims', async () => {
  get.mockReset();
  get.mockResolvedValueOnce({ data: [{ claimedDRepBech32: 'drep-one' }] });
  get.mockImplementationOnce(() => new Promise(() => {}));
  const { result, rerender } = renderHook(
    ({ stake }) => useGetVoterClaimedProfilesQuery('drep-one', stake),
    { wrapper: Wrapper, initialProps: { stake: 'stake-one' } },
  );
  await waitFor(() => expect(result.current.claimedProfiles).toHaveLength(1));
  rerender({ stake: 'stake-two' });
  expect(result.current.claimedProfiles).toBeUndefined();
  expect(result.current.isClaimedProfilesLoading).toBe(true);
});

test('re-entering after every observer leaves rechecks cached session claims', async () => {
  get.mockReset();
  get.mockResolvedValueOnce({ data: [{ claimedDRepBech32: 'drep-one' }] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const shared = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const first = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper: shared },
  );
  await waitFor(() =>
    expect(first.result.current.claimedProfiles).toHaveLength(1),
  );
  first.unmount();
  let finish!: (value: { data: unknown[] }) => void;
  get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const reentry = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper: shared },
  );
  expect(reentry.result.current.isClaimedProfilesFetching).toBe(true);
  expect(get).toHaveBeenCalledTimes(2);
  finish({ data: [] });
  await waitFor(() =>
    expect(reentry.result.current.claimedProfiles).toEqual([]),
  );
  expect(reentry.result.current.isClaimedProfilesFetching).toBe(false);
  reentry.unmount();
  client.clear();
});
