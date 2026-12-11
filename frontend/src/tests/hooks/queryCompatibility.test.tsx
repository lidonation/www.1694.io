import { test, expect, afterEach, vi, beforeEach } from 'vitest';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { getAdaHolderCurrentDelegation } from '@/services/requests/getAdaHolderCurrentDelegation';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useOAuth } from '@/hooks/useOAuth';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { getOAuthProviders } from '@/services/requests/oAuthQueries';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';

vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { stakeKey: 'key', stakeKeyBech32: 'stake_test' },
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addWarningAlert: vi.fn() }),
}));
vi.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (id: string) => id,
  formatNumberTimeToReadable: vi.fn(),
}));
vi.mock('@/services/requests/oAuthQueries', () => ({
  getOAuthProviders: vi.fn(),
  getOAuthProvider: vi.fn(),
  createOAuth: vi.fn(),
  updateOAuth: vi.fn(),
  deleteOAuth: vi.fn(),
  getCheckOAuthProvider: vi.fn(),
  initiateRefreshOAuth: vi.fn(),
}));
vi.mock('@/services/requests/getDRepTimeline', () => ({
  getDRepTimeline: vi.fn(),
}));

/** The site source answers empty; each test scripts the chain source. */
const emptySource = { epochs: [], nextCursor: null, prevCursor: null };
const chain = vi.fn<typeof getDRepTimeline>();
beforeEach(() => {
  vi.mocked(getDRepTimeline).mockImplementation((id, options) =>
    options?.sources === 'site'
      ? Promise.resolve(emptySource)
      : chain(id, options),
  );
});

const clients: QueryClient[] = [];
function harness() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  clients.push(client);
  return {
    client,
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
}
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  vi.resetAllMocks();
});

test('OAuth reads metadata for the cookie session without importing browser credentials', async () => {
  const { wrapper } = harness();
  vi.mocked(getOAuthProviders).mockResolvedValue([]);
  const { result } = renderHook(() => useOAuth('stake_test'), { wrapper });
  await waitFor(() =>
    expect(result.current.isLoadingOAuthProviders).toBe(false),
  );
  expect(getOAuthProviders).toHaveBeenCalledWith();
  expect(result.current).not.toHaveProperty('createOAuth');
  expect(result.current).not.toHaveProperty('updateOAuth');
});

test('an enabled query reports loading until its first result arrives', async () => {
  const { wrapper } = harness();
  let resolveDelegation: (value: unknown) => void = () => {};
  vi.mocked(getAdaHolderCurrentDelegation).mockReturnValue(
    new Promise((resolve) => {
      resolveDelegation = resolve;
    }),
  );
  const { result } = renderHook(
    () => useGetAdaHolderCurrentDelegationQuery('stake_test'),
    { wrapper },
  );
  expect(result.current.isCurrentDelegationLoading).toBe(true);
  await act(async () => {
    resolveDelegation({ drepId: 'drep_test' });
  });
  await waitFor(() =>
    expect(result.current.isCurrentDelegationLoading).toBe(false),
  );
  expect(result.current.currentDelegation).toEqual({ drepId: 'drep_test' });
});

test('timeline pages still merge and deduplicate epochs/items after query callback removal', async () => {
  const { wrapper, client } = harness();
  chain
    .mockResolvedValueOnce({
      epochs: [
        Object.freeze({ epochNo: 10, items: Object.freeze([{ id: 'a' }]) }),
      ],
      nextCursor: '9',
      prevCursor: null,
    })
    .mockResolvedValueOnce({
      epochs: [
        { epochNo: 10, items: [{ id: 'a' }, { id: 'b' }] },
        { epochNo: 9, items: [{ id: 'c' }] },
      ],
      nextCursor: null,
      prevCursor: 'newer',
    });
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep_test'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.epochs).toHaveLength(1));
  act(() => result.current.setCursor('9'));
  await waitFor(() => expect(result.current.epochs).toHaveLength(2));
  expect(result.current.epochs[0].items.map((item) => item.id)).toEqual([
    'a',
    'b',
  ]);
  expect(result.current.hasNextPage).toBe(false);
  // The first page is already at the tip; the older page's reverse cursor
  // points into loaded history, not a newer page beyond the visible range.
  expect(result.current.hasPrevPage).toBe(false);
  act(() =>
    client.setQueryData([QUERY_KEYS.getDRepTimelineKey, 'other-profile'], {
      epochs: [{ epochNo: 999, items: [{ id: 'unrelated' }] }],
      nextCursor: 'wrong',
    }),
  );
  expect(result.current.epochs.map((epoch) => epoch.epochNo)).toEqual([10, 9]);
  expect(result.current.hasNextPage).toBe(false);
});

// react-query 3 reported a disabled query without data as idle (isLoading
// false); v5 reports it as pending, so the hooks must expose v5 isLoading.
test('disabled profile/delegation queries are not loading and do not fetch', () => {
  const { wrapper } = harness();
  const { result } = renderHook(
    () => ({
      profile: useGetSingleDRepQuery(),
      delegation: useGetAdaHolderCurrentDelegationQuery(undefined),
    }),
    { wrapper },
  );
  expect(result.current.profile.isDRepLoading).toBe(false);
  expect(result.current.delegation.isCurrentDelegationLoading).toBe(false);
  expect(result.current.profile.dRep).toBeUndefined();
  expect(result.current.delegation.currentDelegation).toBeUndefined();
  expect(getSingleDRepViaVoterId).not.toHaveBeenCalled();
  expect(getAdaHolderCurrentDelegation).not.toHaveBeenCalled();
});

vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: vi.fn(),
}));
vi.mock('@/services/requests/getAdaHolderCurrentDelegation', () => ({
  getAdaHolderCurrentDelegation: vi.fn(),
}));
