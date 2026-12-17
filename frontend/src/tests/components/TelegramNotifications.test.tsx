import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { TelegramNotifications } from '@/components/molecules/TelegramNotifications';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
const session = { role: 'drep', credential: 'owner-a' } as GovernanceSession;
const identity = { role: session.role, credential: session.credential };
const status = (overrides = {}) => ({
  data: {
    ...identity,
    enabled: true,
    connected: false,
    pending: 0,
    failed: 0,
    ...overrides,
  },
});
const agent = createAgent();
function mount() {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TelegramNotifications session={session} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(axiosInstance.get).mockResolvedValue(status());
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: {} });
});
test('link creation requires verification; refresh alone confirms connection', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://t.me/example_bot?start=secret',
      expiresInSeconds: 300,
    },
  });
  mount();
  await screen.findByRole('button', {
    name: 'Create Telegram verification link',
  });
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const control of controls) expect(control.label).toBeTruthy();
  expect(controls.map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      'Create Telegram verification link',
      'Refresh verification',
    ]),
  );
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [
            { ref: 'Create Telegram verification link', action: 'press' },
          ],
        })
      ).ok,
    ).toBe(true);
  });
  expect(
    await screen.findByRole('link', { name: /Verify in Telegram/ }),
  ).toHaveAttribute('href', 'https://t.me/example_bot?start=secret');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/link',
    identity,
  );
  expect(
    screen.queryByText('Telegram verified and connected.'),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Creating a link does not connect/)).toBeVisible();
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh verification' }));
  expect(
    await screen.findByText('Telegram verified and connected.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: /Verify in Telegram/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(
    screen.getByRole('heading', { name: 'Telegram delivery' }).parentElement!,
  );
});
test('retry reports queued deliveries, unlink waits for refreshed status', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ connected: true, pending: 1, failed: 2 }),
  );
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: { retried: 2 } });
  mount();
  await screen.findByRole('button', {
    name: 'Retry failed Telegram deliveries',
  });
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Retry failed Telegram deliveries', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(
    await screen.findByText(
      'Queued 2 Telegram deliveries for retry. This does not confirm delivery.',
    ),
  ).toBeVisible();
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/retry',
    identity,
  );
  vi.mocked(axiosInstance.get).mockResolvedValue(status());
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Unlink Telegram', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(await screen.findByText('Telegram unlinked.')).toBeVisible();
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/unlink',
    identity,
  );
  expect(
    screen.queryByText('Telegram verified and connected.'),
  ).not.toBeInTheDocument();
});
test.each([401, 403, 409, 503])(
  'failed link %s never implies connection',
  async (code) => {
    vi.mocked(axiosInstance.post).mockRejectedValue({
      isAxiosError: true,
      response: { status: code },
    });
    mount();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Create Telegram verification link',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      code === 503
        ? 'disabled or not configured'
        : 'Your governance session expired or changed.',
    );
    expect(
      screen.queryByText('Telegram verified and connected.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  },
);
test('disabled, offline, and foreign identity states cannot create links', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ enabled: false }));
  mount();
  expect(await screen.findByText(/disabled or not configured/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Create Telegram verification link' }),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh verification' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not load Telegram status.',
  );
  expect(
    screen.queryByText(/disabled or not configured/),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ credential: 'other', connected: true }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh verification' }));
  await waitFor(() => expect(axiosInstance.get).toHaveBeenCalledTimes(3));
  expect(
    screen.queryByText('Telegram verified and connected.'),
  ).not.toBeInTheDocument();
  expect(axiosInstance.post).not.toHaveBeenCalled();
});

test('unconfigured status is distinct from an offline load', async () => {
  vi.mocked(axiosInstance.get).mockRejectedValue({
    isAxiosError: true,
    response: { status: 503 },
  });
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'disabled or not configured',
  );
  expect(
    screen.queryByRole('button', { name: 'Create Telegram verification link' }),
  ).not.toBeInTheDocument();
});
test('unsafe verification URLs never render a navigable link', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: { url: 'javascript:alert(1)', expiresInSeconds: 300 },
  });
  mount();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Create Telegram verification link',
    }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not update Telegram delivery.',
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
test('accepted mutation with offline refresh never implies delivery or connection', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://t.me/example_bot?start=secret',
      expiresInSeconds: 300,
    },
  });
  mount();
  await screen.findByRole('button', {
    name: 'Create Telegram verification link',
  });
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(
    screen.getByRole('button', { name: 'Create Telegram verification link' }),
  );
  expect(
    await screen.findByText(
      'Your Telegram request was accepted, but status could not be refreshed. Refresh verification.',
    ),
  ).toBeVisible();
  expect(
    screen.queryByText('Telegram verified and connected.'),
  ).not.toBeInTheDocument();
});
test('a single retried delivery is reported in the singular', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ connected: true, pending: 0, failed: 1 }),
  );
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: { retried: 1 } });
  mount();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Retry failed Telegram deliveries',
    }),
  );
  expect(
    await screen.findByText(
      'Queued 1 Telegram delivery for retry. This does not confirm delivery.',
    ),
  ).toBeVisible();
});
