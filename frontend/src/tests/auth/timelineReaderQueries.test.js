import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';

jest.mock('@/context/authContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/globalContext', () => ({ useWallet: jest.fn() }));
jest.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addWarningAlert: jest.fn() }),
}));
jest.mock('@/lib', () => ({ convertDrepPhraseToCIP105: (value) => value }));
jest.mock('@/services/requests/getDRepTimeline', () => ({
  getDRepTimeline: jest.fn(),
}));
const setReader = (key, authenticated = true) => {
  useAuth.mockReturnValue({
    isAuthenticated: authenticated,
    accountInfo: { stakeKeyBech32: key },
  });
  useWallet.mockReturnValue({
    wallet: { stakeKey: 'wallet', stakeKeyBech32: 'wallet-bech32' },
  });
};
const page = (title, epochNo = 9) => ({
  epochs: [{ epochNo, items: [{ id: title, title }] }],
  nextCursor: '6_older',
  prevCursor: null,
});
let client;
const wrapper = ({ children }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  jest.clearAllMocks();
  setReader('owner');
});
afterEach(() => client.clear());
it('clears accumulated pages immediately and refetches from the start on session transitions', async () => {
  getDRepTimeline.mockResolvedValueOnce(page('owner'));
  const { result, rerender } = renderHook(
    () => useGetDRepTimelineQuery('drep'),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.epochs).toEqual(page('owner').epochs),
  );
  getDRepTimeline.mockResolvedValueOnce(page('older-owner', 5));
  act(() => result.current.setCursor('6_older'));
  await waitFor(() => expect(result.current.epochs).toHaveLength(2));
  for (const [key, authenticated] of [
    ['owner', false],
    ['other', true],
    ['owner', true],
  ]) {
    setReader(key, authenticated);
    getDRepTimeline.mockImplementation(() => new Promise(() => {}));
    const before = getDRepTimeline.mock.calls.length;
    rerender();
    expect(result.current.epochs).toEqual([]);
    expect(result.current.DRepActivity).toEqual([]);
    expect(result.current.nextCursor).toBeNull();
    expect(result.current.prevCursor).toBeNull();
    expect(result.current.isInitialLoad).toBe(true);
    await waitFor(() =>
      expect(getDRepTimeline.mock.calls.length).toBeGreaterThan(before),
    );
    expect(getDRepTimeline.mock.calls.at(-1)[5]).toBeUndefined();
    expect(getDRepTimeline.mock.calls.at(-1)[8]).toBe('older');
  }
});
it('does not merge an earlier reader response after the reader changes', async () => {
  let resolveOld;
  getDRepTimeline.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  const { result, rerender } = renderHook(
    () => useGetDRepTimelineQuery('drep'),
    { wrapper },
  );
  await waitFor(() => expect(getDRepTimeline).toHaveBeenCalledTimes(1));
  setReader('owner', false);
  getDRepTimeline.mockResolvedValueOnce(page('public'));
  rerender();
  await waitFor(() =>
    expect(result.current.epochs).toEqual(page('public').epochs),
  );
  await act(async () => resolveOld(page('owner-secret')));
  expect(result.current.epochs).toEqual(page('public').epochs);
});
it('resets pagination for wallet and profile changes too', async () => {
  getDRepTimeline.mockResolvedValue(page('first'));
  const { result, rerender } = renderHook(
    ({ id }) => useGetDRepTimelineQuery(id),
    { wrapper, initialProps: { id: 'a' } },
  );
  await waitFor(() => expect(result.current.epochs).toHaveLength(1));
  getDRepTimeline.mockImplementation(() => new Promise(() => {}));
  useWallet.mockReturnValue({
    wallet: { stakeKey: 'changed', stakeKeyBech32: 'changed-bech32' },
  });
  rerender({ id: 'a' });
  expect(result.current.epochs).toEqual([]);
  rerender({ id: 'b' });
  expect(result.current.epochs).toEqual([]);
});
