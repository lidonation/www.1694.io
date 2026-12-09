import { afterEach, expect, test, vi, beforeEach } from 'vitest';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { startSession, clearSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  accountInfo: { stakeKeyBech32: 'owner' },
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { stakeKey: 'owner', stakeKeyBech32: 'owner' } }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addWarningAlert: vi.fn() }),
}));
vi.mock('@/lib', () => ({ convertDrepPhraseToCIP105: (id: string) => id }));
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
let client: QueryClient;
afterEach(() => {
  client?.clear();
  clearSession();
  vi.resetAllMocks();
  auth.isAuthenticated = true;
  auth.accountInfo.stakeKeyBech32 = 'owner';
});
const response = (id: string) => ({
  epochs: [
    {
      epochNo: 609,
      items: [
        {
          id,
          type: 'note',
          visibility: id === 'public' ? 'everyone' : 'myself',
        },
      ],
    },
  ],
  nextCursor: null,
  prevCursor: null,
});
function harness() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}
test('signing out clears restricted entries immediately, and ignores a late older-page response', async () => {
  startSession({
    stakeKey: 'owner',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00Z',
  });
  const pending = Promise.withResolvers<ReturnType<typeof response>>();
  chain
    .mockResolvedValueOnce({ ...response('restricted'), nextCursor: '608' })
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(response('public'));
  const { result, rerender } = renderHook(
    () => useGetDRepTimelineQuery('drep'),
    { wrapper: harness() },
  );
  await waitFor(() =>
    expect(result.current.epochs[0]?.items[0]?.id).toBe('restricted'),
  );
  act(() => result.current.setCursor('608'));
  await waitFor(() => expect(chain).toHaveBeenCalledTimes(2));
  act(() => {
    clearSession();
    auth.isAuthenticated = false;
    rerender();
  });
  expect(JSON.stringify(result.current.epochs)).not.toContain('restricted');
  await act(async () => pending.resolve(response('late-secret')));
  await waitFor(() =>
    expect(result.current.epochs[0]?.items[0]?.id).toBe('public'),
  );
  expect(JSON.stringify(result.current.epochs)).not.toContain('late-secret');
});
test('sign-in, wallet switch and a renewed same-wallet session each refetch independently', async () => {
  auth.isAuthenticated = false;
  chain
    .mockResolvedValueOnce(response('public'))
    .mockResolvedValueOnce(response('owner'))
    .mockResolvedValueOnce(response('other'))
    .mockResolvedValueOnce(response('renewed'));
  const { result, rerender } = renderHook(
    () => useGetDRepTimelineQuery('drep'),
    { wrapper: harness() },
  );
  await waitFor(() =>
    expect(result.current.epochs[0]?.items[0]?.id).toBe('public'),
  );
  for (const id of ['owner', 'other', 'renewed']) {
    act(() => {
      startSession({
        stakeKey: id,
        loginMethod: AuthMethod.HOT_WALLET,
        expiresAt: '2030-01-01T00:00:00Z',
      });
      auth.isAuthenticated = true;
      auth.accountInfo.stakeKeyBech32 = id === 'renewed' ? 'other' : id;
      rerender();
    });
    await waitFor(() =>
      expect(result.current.epochs[0]?.items[0]?.id).toBe(id),
    );
  }
  expect(chain).toHaveBeenCalledTimes(4);
});

test('signed-out rendering withholds a restricted response while cookie logout is still completing', async () => {
  auth.isAuthenticated = false;
  chain.mockResolvedValueOnce(response('stale-cookie-secret'));
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
    wrapper: harness(),
  });
  await waitFor(() => expect(result.current.isInitialLoad).toBe(false));
  expect(JSON.stringify(result.current.epochs)).not.toContain(
    'stale-cookie-secret',
  );
});

test('anonymous server seed opens at its cursor and is never reused after a signed-in identity', async () => {
  auth.isAuthenticated = false;
  const seed = { ...response('public'), nextCursor: '608' };
  const pending = Promise.withResolvers<ReturnType<typeof response>>();
  chain.mockReturnValue(pending.promise);
  const { result, rerender } = renderHook(
    () =>
      useGetDRepTimelineQuery('drep', undefined, 20, {
        initialCursor: '609',
        initialPage: seed,
      }),
    { wrapper: harness() },
  );
  expect(result.current.epochs[0]?.items[0]?.id).toBe('public');
  expect(chain).not.toHaveBeenCalled();
  act(() => {
    startSession({
      stakeKey: 'owner',
      loginMethod: AuthMethod.HOT_WALLET,
      expiresAt: '2030-01-01T00:00:00Z',
    });
    auth.isAuthenticated = true;
    rerender();
  });
  expect(result.current.epochs).toEqual([]);
  await act(async () => pending.resolve(response('owner-secret')));
  await waitFor(() =>
    expect(result.current.epochs[0]?.items[0]?.id).toBe('owner-secret'),
  );
  const logout = Promise.withResolvers<ReturnType<typeof response>>();
  chain.mockReturnValue(logout.promise);
  act(() => {
    clearSession();
    auth.isAuthenticated = false;
    rerender();
  });
  expect(result.current.epochs).toEqual([]);
  await waitFor(() => expect(chain).toHaveBeenCalledTimes(2));
});

test('changing filters from a latest-page server seed fetches the filtered record instead of reseeding unfiltered counts', async () => {
  auth.isAuthenticated = false;
  const seed = { ...response('public'), matchingEventCount: 500 };
  chain.mockResolvedValue({
    ...response('filtered'),
    matchingEventCount: 2,
  });
  const { result, rerender } = renderHook(
    ({
      filters,
      initialPage,
    }: {
      filters?: string[];
      initialPage?: typeof seed;
    }) => useGetDRepTimelineQuery('drep', filters, 20, { initialPage }),
    {
      initialProps: { filters: undefined, initialPage: seed },
      wrapper: harness(),
    },
  );
  expect(result.current.firstPage?.matchingEventCount).toBe(500);
  rerender({ filters: ['n'], initialPage: undefined });
  await waitFor(() => expect(chain).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(result.current.firstPage?.matchingEventCount).toBe(2),
  );
});
