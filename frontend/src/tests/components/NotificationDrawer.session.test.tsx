import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import { governanceSessionKey } from '@/components/votingCenter/useVotingCenter';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';
import { renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const wallet = vi.hoisted(() => ({ isConnected: false }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet,
    user: { signatureData: { currentSignatureId: 'wallet-id' } },
  }),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: vi.fn() }),
}));
vi.mock('@/hooks/useGetUserNotificationQuery', () => ({
  useGetUserNotificationQuery: () => ({}),
}));

const session: GovernanceSession = {
  role: 'drep',
  credential: 'drep-a',
  expiresAt: '2027-01-01T00:00:00Z',
};
const inbox = '/voting-center/notifications';
const sessionPath = '/auth/governance/session';
const refused = {
  isAxiosError: true,
  response: { status: 401, data: { code: 'governance_sign_in_required' } },
};
const get = vi.mocked(axiosInstance.get);
const successfulRead = (path: string) => ({
  data:
    path === sessionPath ? session : { ...session, items: [], enabled: true },
});
function mount(cached = false) {
  const client = new QueryClient();
  if (cached) client.setQueryData(governanceSessionKey, session);
  client.setQueryData(['voting-center', 'old-cache'], ['old notice']);
  renderUi(
    <QueryClientProvider client={client}>
      <NotificationDrawer />
    </QueryClientProvider>,
  );
  return client;
}
function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
}

beforeEach(() => {
  wallet.isConnected = false;
  get.mockReset();
});

test.each([true, false])(
  'a session outage offers retry, not verification (wallet: %s)',
  async (connected) => {
    wallet.isConnected = connected;
    get
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
      .mockImplementation(async (path) => successfulRead(path));
    const client = mount();
    open();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText(/verify your governance session/i)).toBeNull();
    fireEvent.click(retry);
    await waitFor(() =>
      expect(client.getQueryData(governanceSessionKey)).toEqual(session),
    );
    await waitFor(() =>
      expect(get.mock.calls.map(([url]) => url)).toContain(inbox),
    );
  },
);

test.each([inbox, '/voting-center/telegram'])(
  '%s refuses the session: clear its cached data and keep the sign-in prompt open',
  async (path) => {
    const reply = Promise.withResolvers<never>();
    get.mockImplementation(async (requested) =>
      requested === path ? reply.promise : successfulRead(requested),
    );
    const client = mount();
    open();
    await waitFor(() =>
      expect(get.mock.calls.map(([url]) => url)).toContain(path),
    );
    await act(async () => reply.reject(refused));
    await waitFor(() =>
      expect(client.getQueryData(governanceSessionKey)).toBeNull(),
    );
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
    expect(
      await screen.findByText(/connect your wallet to see notifications/i),
    ).toBeVisible();
    expect(screen.queryByText('We could not load notifications')).toBeNull();
    expect(
      client
        .getQueryCache()
        .findAll({ queryKey: ['voting-center'] })
        .filter((query) => query.state.data !== undefined),
    ).toEqual([]);
  },
);

test('does not send protected reads while rechecking a cached session on mount', async () => {
  const check = Promise.withResolvers<never>();
  get.mockImplementation(async (path) =>
    path === sessionPath ? check.promise : successfulRead(path),
  );
  const client = mount(true);
  open();
  await waitFor(() =>
    expect(get.mock.calls.map(([path]) => path)).toContain(sessionPath),
  );
  await act(async () => check.reject(refused));
  await waitFor(() =>
    expect(client.getQueryData(governanceSessionKey)).toBeNull(),
  );
  expect(
    await screen.findByText(/connect your wallet to see notifications/i),
  ).toBeVisible();
  expect(get.mock.calls.every(([path]) => path === sessionPath)).toBe(true);
});

test('rechecks the cookie before opening a previously verified drawer', async () => {
  get.mockImplementation(async (path) => successfulRead(path));
  const client = mount();
  await waitFor(() =>
    expect(get.mock.calls.map(([path]) => path)).toContain(inbox),
  );
  get.mockClear();
  const check = Promise.withResolvers<never>();
  get.mockImplementation(async (path) =>
    path === sessionPath ? check.promise : successfulRead(path),
  );
  open();
  await waitFor(() =>
    expect(get.mock.calls.map(([path]) => path)).toContain(sessionPath),
  );
  await act(async () => check.reject(refused));
  await waitFor(() =>
    expect(client.getQueryData(governanceSessionKey)).toBeNull(),
  );
  expect(
    await screen.findByText(/connect your wallet to see notifications/i),
  ).toBeVisible();
  expect(get.mock.calls.map(([path]) => path)).toEqual([sessionPath]);
});

test('the inbox never reads DRep subscriptions; settings live on their own page', async () => {
  // Only the empty state counts followed DReps, so the inbox here holds a notice.
  get.mockImplementation(async (path) =>
    path === inbox
      ? {
          data: {
            ...session,
            items: [
              {
                id: 1,
                title: 'Vote recorded',
                message: 'A DRep you follow voted.',
                type: 'info',
                createdAt: '2026-12-01T00:00:00Z',
                isRead: false,
                isArchived: false,
                isPersistent: false,
                recipient: session.credential,
              },
            ],
          },
        }
      : successfulRead(path),
  );
  mount();
  open();
  expect(await screen.findByText('Vote recorded')).toBeVisible();
  expect(get.mock.calls.map(([url]) => url)).not.toContain(
    '/voting-center/subscriptions',
  );
  expect(
    screen.getByRole('link', { name: 'Open notification settings' }),
  ).toHaveAttribute('href', '/en/notifications/settings');
  expect(
    screen.getByRole('link', { name: /^Notification settings/ }),
  ).toHaveAttribute('href', '/en/notifications/settings');
});

test('a 503 still shows retry copy and keeps the verified session', async () => {
  get.mockImplementation(async (path) => {
    if (path === inbox) throw { isAxiosError: true, response: { status: 503 } };
    return successfulRead(path);
  });
  const client = mount();
  open();
  expect(
    await screen.findByText('We could not load notifications'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(client.getQueryData(governanceSessionKey)).toEqual(session);
});
