import { act, fireEvent, screen } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { ChatNotifications } from '@/components/molecules/ChatNotifications';
import {
  BrowserPushError,
  connectBrowser,
  disconnectBrowser,
  pushSupport,
  testBrowser,
} from '@/hooks/browserPush';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
let here = false;
vi.mock('@/hooks/browserPush', async (original) => ({
  ...(await original<typeof import('@/hooks/browserPush')>()),
  connectBrowser: vi.fn(),
  disconnectBrowser: vi.fn(),
  testBrowser: vi.fn(),
  pushSupport: vi.fn(),
  withThisBrowser: vi.fn((status: { devices: string[] }) =>
    Promise.resolve({
      ...status,
      here,
      elsewhere: status.devices.length - (here ? 1 : 0),
    }),
  ),
}));

const session = { role: 'drep', credential: 'owner-a' } as GovernanceSession;
const answer = (values: object = {}) =>
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: {
      role: session.role,
      credential: session.credential,
      enabled: true,
      connected: false,
      pending: 0,
      failed: 0,
      publicKey: 'the-key',
      devices: [],
      ...values,
    },
  });
const mount = () =>
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatNotifications channel="push" session={session} />
    </QueryClientProvider>,
  );
const press = async (name: string) => {
  const button = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  here = false;
  vi.mocked(pushSupport).mockReturnValue('ready');
  answer();
});
afterEach(() => vi.unstubAllGlobals());

test('connects this browser, sends a test and finishes', async () => {
  vi.mocked(connectBrowser).mockImplementation(async () => {
    here = true;
    answer({ connected: true, devices: ['a'] });
  });
  vi.mocked(testBrowser).mockResolvedValue({
    data: { delivered: true },
  } as Awaited<ReturnType<typeof testBrowser>>);
  const { container } = mount();
  await press('Connect this browser');
  expect(connectBrowser).toHaveBeenCalledWith(session, 'the-key', 'en');
  expect(await screen.findByTestId('push-setup')).toHaveTextContent(
    'This browser is connected.',
  );
  await expectNoAxeViolations(container);
  await press('Send a test message');
  expect(testBrowser).toHaveBeenCalledWith(session);
  await press('Done');
  expect(screen.queryByTestId('push-setup')).toBeNull();
  expect(screen.getByText('Connected in this browser')).toBeVisible();
});

test('disconnects this browser only', async () => {
  here = true;
  answer({ connected: true, devices: ['a', 'b'] });
  mount();
  expect(
    await screen.findByText('Connected here and in 1 other browser'),
  ).toBeVisible();
  await press('Disconnect this browser');
  expect(disconnectBrowser).toHaveBeenCalledWith(session);
  expect(axiosInstance.post).not.toHaveBeenCalled();
});

test('offers to connect here, or to disconnect browsers used elsewhere', async () => {
  answer({ connected: true, devices: ['a', 'b'] });
  mount();
  expect(
    await screen.findByText('Connected in 2 other browsers'),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Connect this browser' }),
  ).toBeEnabled();
  await press('Disconnect all browsers');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/push/unlink',
    { role: 'drep', credential: 'owner-a' },
  );
});

test.each([
  ['unsupported', /cannot receive notifications/],
  ['install', /add 1694 to your Home Screen/],
] as const)(
  'says what to do where push is %s, without a button that cannot work',
  async (support, text) => {
    vi.mocked(pushSupport).mockReturnValue(support);
    answer({ connected: true, devices: ['a'], failed: 1 });
    mount();
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.queryByRole('button', { name: /onnect this/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Retry failed notifications' }),
    ).toBeEnabled();
  },
);

const refusal = (status: number) =>
  new AxiosError('refused', undefined, undefined, undefined, {
    status,
  } as AxiosResponse);
test.each([
  [new BrowserPushError('blocked'), /blocks notifications from 1694/],
  [new BrowserPushError('dismissed'), /were not allowed/],
  [refusal(422), /could not turn on notifications/],
  [refusal(502), /could not reach the notification service/],
])('explains why connecting failed (%s)', async (cause, text) => {
  vi.mocked(connectBrowser).mockRejectedValue(cause);
  mount();
  await press('Connect this browser');
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(screen.queryByTestId('push-setup')).toBeNull();
});
