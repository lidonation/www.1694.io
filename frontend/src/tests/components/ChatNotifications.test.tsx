import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { ChatNotifications } from '@/components/molecules/ChatNotifications';
import type { ChatChannel } from '@/hooks/useChatNotifications';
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
function mount(channel: ChatChannel = 'telegram') {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatNotifications channel={channel} session={session} />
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
    name: 'Connect Telegram',
  });
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const control of controls) expect(control.label).toBeTruthy();
  expect(controls.map((entry) => entry.label)).toEqual(
    expect.arrayContaining(['Connect Telegram']),
  );
  await act(async () => {
    expect(
      (
        await agent.act({
          steps: [{ ref: 'Connect Telegram', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(
    await screen.findByRole('link', { name: /Open the Telegram bot/ }),
  ).toHaveAttribute('href', 'https://t.me/example_bot?start=secret');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/telegram/link',
    identity,
  );
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  expect(
    screen.getByText(/Nothing is connected until you press Start/),
  ).toBeVisible();
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
  fireEvent.click(
    screen.getByRole('button', { name: 'I pressed Start, check now' }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('Connected');
  expect(
    screen.queryByRole('link', { name: /Open the Telegram bot/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(
    screen
      .getByRole('heading', { name: 'Telegram' })
      .closest<HTMLElement>('[data-chat-state]')!,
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
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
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
        name: 'Connect Telegram',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      code === 503
        ? 'disabled or not configured'
        : 'Your governance session expired or changed.',
    );
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  },
);
test('disabled, offline, and foreign identity states cannot create links', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ enabled: false }));
  mount();
  expect(await screen.findByText(/disabled or not configured/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Connect Telegram' }),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not load Telegram status.',
  );
  expect(
    screen.queryByText(/disabled or not configured/),
  ).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockResolvedValue(
    status({ credential: 'other', connected: true }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  await waitFor(() => expect(axiosInstance.get).toHaveBeenCalledTimes(3));
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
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
    screen.queryByRole('button', { name: 'Connect Telegram' }),
  ).not.toBeInTheDocument();
});
test('unsafe verification URLs never render a navigable link', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: { url: 'javascript:alert(1)', expiresInSeconds: 300 },
  });
  mount();
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Connect Telegram',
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
    name: 'Connect Telegram',
  });
  vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Connect Telegram' }));
  expect(
    await screen.findByText(
      'Your Telegram request was accepted, but status could not be refreshed. Refresh verification.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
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

test('Discord asks to join the server, then consent, and confirms only after refresh', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({
    data: {
      url: 'https://discord.com/oauth2/authorize?client_id=1&state=secret',
      expiresInSeconds: 600,
      invite: 'https://discord.gg/example',
    },
  });
  mount('discord');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Connect Discord' }),
  );
  expect(
    await screen.findByRole('link', { name: /Join the server/ }),
  ).toHaveAttribute('href', 'https://discord.gg/example');
  expect(
    screen.getByRole('link', { name: /Open Discord authorization/ }),
  ).toHaveAttribute(
    'href',
    'https://discord.com/oauth2/authorize?client_id=1&state=secret',
  );
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/discord/link',
    identity,
  );
  expect(screen.getByText(/until you approve in Discord/)).toBeVisible();
  vi.mocked(axiosInstance.get).mockResolvedValue(status({ connected: true }));
  fireEvent.click(
    screen.getByRole('button', { name: 'I approved, check now' }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('Connected');
  await expectNoAxeViolations(
    screen
      .getByRole('heading', { name: 'Discord' })
      .closest<HTMLElement>('[data-chat-state]')!,
  );
});

test('Discord refuses a consent or invite link on another host', async () => {
  for (const data of [
    { url: 'https://evil.example/oauth2/authorize', expiresInSeconds: 600 },
    {
      url: 'https://discord.com/oauth2/authorize',
      expiresInSeconds: 600,
      invite: 'https://evil.example/invite',
    },
  ]) {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data });
    const view = mount('discord');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Connect Discord' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not update Discord delivery. Try again.',
    );
    expect(screen.queryByTestId('discord-link-steps')).not.toBeInTheDocument();
    view.unmount();
  }
});
