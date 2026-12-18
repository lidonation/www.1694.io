import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import { NotificationSettingsPage } from '@/components/notifications/NotificationSettingsPage';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session: GovernanceSession = {
  role: 'drep',
  credential: 'drep-a',
  expiresAt: '2027-01-01T00:00:00Z',
};
const echo = { role: session.role, credential: session.credential };
const get = vi.mocked(axiosInstance.get);
function telegram(overrides = {}) {
  return {
    ...echo,
    enabled: true,
    connected: true,
    pending: 0,
    failed: 0,
    ...overrides,
  };
}
function serve(status: object) {
  get.mockImplementation(async (path) => {
    if (path === '/auth/governance/session') return { data: session };
    if (path === '/voting-center/telegram') return { data: status };
    return { data: { ...echo, enabled: true, items: [{ drep: 'drep1abc' }] } };
  });
}
function mount() {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <main>
        <NotificationSettingsPage />
      </main>
    </QueryClientProvider>,
  );
}

beforeEach(() => get.mockReset());

test('shows the on-site inbox, Telegram and Discord channels, and followed DReps', async () => {
  serve(telegram());
  mount();
  expect(
    screen.getByRole('heading', { level: 1, name: 'Notification settings' }),
  ).toBeVisible();
  expect(await screen.findByText('drep1abc')).toBeVisible();
  const channels = screen.getByRole('region', { name: 'Channels' });
  expect(
    [...channels.querySelectorAll('h3')].map((h) => h.textContent),
  ).toEqual(['On-site inbox', 'Telegram', 'Discord']);
  expect(await screen.findByText('Connected')).toBeVisible();
  expect(screen.queryByTestId('telegram-relink')).toBeNull();
  await expectNoAxeViolations(document.body);
});

test('failed deliveries on a connected Telegram ask for a relink', async () => {
  serve(telegram({ failed: 3 }));
  mount();
  const callout = await screen.findByTestId('telegram-relink');
  expect(callout).toHaveTextContent('Telegram did not deliver 3 alerts');
  expect(screen.getByText('Needs relinking')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Relink Telegram' })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Retry failed Telegram deliveries' }),
  ).toBeVisible();
});

test('without a governance session the page points to the Voting Center', async () => {
  get.mockImplementation(async (path) => {
    if (path === '/auth/governance/session')
      throw Object.assign(new Error('refused'), {
        isAxiosError: true,
        response: { status: 401, data: {} },
      });
    return { data: {} };
  });
  mount();
  expect(
    await screen.findByRole('link', { name: 'Go to the Voting Center' }),
  ).toBeVisible();
  expect(get.mock.calls.map(([path]) => path)).toEqual([
    '/auth/governance/session',
  ]);
});
