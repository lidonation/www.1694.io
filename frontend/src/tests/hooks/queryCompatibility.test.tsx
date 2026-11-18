import { QUERY_KEYS } from '@/constants/queryKeys';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { getAdaHolderCurrentDelegation } from '@/services/requests/getAdaHolderCurrentDelegation';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useOAuth } from '@/hooks/useOAuth';
import { useGetNotesQuery } from '@/hooks/useGetNotesQuery';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { OAuthProviderType } from '@/models/oauth';
import {
  createOAuth,
  getOAuthProviders,
} from '@/services/requests/oAuthQueries';
import { getNotes } from '@/services/requests/getNotes';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';

jest.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { stakeKey: 'key', stakeKeyBech32: 'stake_test' },
  }),
}));
jest.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addWarningAlert: jest.fn() }),
}));
jest.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (id: string) => id,
  formatNumberTimeToReadable: jest.fn(),
}));
jest.mock('@/services/requests/oAuthQueries', () => ({
  getOAuthProviders: jest.fn(),
  getOAuthProvider: jest.fn(),
  createOAuth: jest.fn(),
  updateOAuth: jest.fn(),
  deleteOAuth: jest.fn(),
  getCheckOAuthProvider: jest.fn(),
  initiateRefreshOAuth: jest.fn(),
}));
jest.mock('@/services/requests/getNotes', () => ({ getNotes: jest.fn() }));
jest.mock('@/services/requests/getDRepTimeline', () => ({
  getDRepTimeline: jest.fn(),
}));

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
  jest.resetAllMocks();
});

test('OAuth retains its public loading flag and invalidates the same provider keys', async () => {
  const { client, wrapper } = harness();
  const invalidation = jest.spyOn(client, 'invalidateQueries');
  jest.mocked(getOAuthProviders).mockResolvedValue([]);
  let resolveCreate: (value: unknown) => void = () => {};
  jest.mocked(createOAuth).mockReturnValue(
    new Promise((resolve) => {
      resolveCreate = resolve;
    }),
  );
  const { result } = renderHook(() => useOAuth('stake_test'), { wrapper });
  await waitFor(() =>
    expect(result.current.isLoadingOAuthProviders).toBe(false),
  );
  const payload = {
    provider: OAuthProviderType.GOVTOOLS,
    stakeKeyBech32: 'stake_test',
    accessToken: 'synthetic-token',
  };
  let pending: Promise<unknown>;
  act(() => {
    pending = result.current.createOAuth(payload);
  });
  await waitFor(() => expect(result.current.isCreatingOAuth).toBe(true));
  await act(async () => {
    resolveCreate({ id: 1 });
    await pending;
  });
  await waitFor(() => expect(result.current.isCreatingOAuth).toBe(false));
  expect(invalidation).toHaveBeenCalledWith({
    queryKey: ['oauth', 'providers', 'stake_test'],
  });
  expect(invalidation).toHaveBeenCalledWith({
    queryKey: ['oauth', 'provider', 'stake_test', OAuthProviderType.GOVTOOLS],
  });
});

test('an enabled query reports loading until its first result arrives', async () => {
  const { wrapper } = harness();
  let resolveDelegation: (value: unknown) => void = () => {};
  jest.mocked(getAdaHolderCurrentDelegation).mockReturnValue(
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

test('note pagination retains the previous batch until the next batch resolves', async () => {
  const { wrapper } = harness();
  const first = [{ note_id: 3 }];
  let resolveNext: (value: unknown) => void = () => {};
  jest
    .mocked(getNotes)
    .mockResolvedValueOnce(first)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNext = resolve;
      }),
    );
  const { result, rerender } = renderHook(
    ({ currentNote }) => useGetNotesQuery({ currentNote }),
    { initialProps: { currentNote: 3 }, wrapper },
  );
  await waitFor(() => expect(result.current.Notes).toEqual(first));
  rerender({ currentNote: 2 });
  await waitFor(() => expect(result.current.isPreviousData).toBe(true));
  expect(result.current.Notes).toEqual(first);
  await act(async () => {
    resolveNext([{ note_id: 2 }]);
  });
  await waitFor(() => expect(result.current.Notes).toEqual([{ note_id: 2 }]));
  expect(result.current.isPreviousData).toBe(false);
});

test('timeline pages still merge and deduplicate epochs/items after query callback removal', async () => {
  const { wrapper, client } = harness();
  jest
    .mocked(getDRepTimeline)
    .mockResolvedValueOnce({
      epochs: [
        Object.freeze({ epochNo: 10, items: Object.freeze([{ id: 'a' }]) }),
      ],
      nextCursor: 'older',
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
  act(() => result.current.setCursor('older'));
  await waitFor(() => expect(result.current.epochs).toHaveLength(2));
  expect(result.current.epochs[0].items.map((item) => item.id)).toEqual([
    'a',
    'b',
  ]);
  expect(result.current.hasNextPage).toBe(false);
  expect(result.current.hasPrevPage).toBe(true);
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

jest.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: jest.fn(),
}));
jest.mock('@/services/requests/getAdaHolderCurrentDelegation', () => ({
  getAdaHolderCurrentDelegation: jest.fn(),
}));
