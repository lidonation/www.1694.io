import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { NotificationPreferenceGrid } from '@/components/notifications/NotificationPreferenceGrid';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations } from './ui/helpers';

const telegram = vi.hoisted(() => ({
  data: { enabled: true, connected: true, pending: 0, failed: 0 },
}));
const discord = vi.hoisted(() => ({
  data: { enabled: true, connected: false, pending: 0, failed: 0 },
}));
vi.mock('@/hooks/useChatNotifications', async (original) => ({
  ...(await original<typeof import('@/hooks/useChatNotifications')>()),
  useChatChannelStatuses: () => [
    { channel: 'telegram', data: telegram.data },
    { channel: 'discord', data: discord.data },
  ],
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session = {
  role: 'delegator',
  credential: 'owner-a',
} as GovernanceSession;
const events = [
  {
    event: 'followed-drep-vote',
    channels: { site: true, telegram: true, discord: true },
  },
  {
    event: 'new-action',
    channels: { site: false, telegram: null, discord: null },
  },
];
const vote = 'A DRep you follow votes';
const action = 'A new governance action opens';

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <NotificationPreferenceGrid session={session} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
const box = (name: string) => screen.findByRole('checkbox', { name });

beforeEach(() => {
  vi.clearAllMocks();
  telegram.data = { enabled: true, connected: true, pending: 0, failed: 0 };
  discord.data = { enabled: true, connected: false, pending: 0, failed: 0 };
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { ...session, events },
  });
  vi.mocked(axiosInstance.post).mockResolvedValue({});
});

test('shows the saved choice per event and channel, and no control where a channel cannot carry the event', async () => {
  const { container } = mount();
  expect(await box(`${vote}: On-site`)).toBeChecked();
  expect(await box(`${vote}: Telegram`)).toBeChecked();
  expect(await box(`${action}: On-site`)).not.toBeChecked();
  expect(
    screen.queryByRole('checkbox', { name: `${action}: Telegram` }),
  ).toBeNull();
  expect(screen.getByText('Not available on Telegram yet')).toBeInTheDocument();
  expect(
    screen.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual(['Tell me when…', '1On-site', 'TTelegram']);
  await expectNoAxeViolations(container);
});

test('keeps an always-on channel checked and unchangeable, but lets its chats switch off', async () => {
  const hidden = '1694.io hides one of your notes';
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: {
      ...session,
      events: [
        {
          event: 'note-hidden',
          channels: { site: true, telegram: true, discord: true },
          fixed: ['site'],
        },
      ],
    },
  });
  const { container } = mount();
  const site = await box(`${hidden}: On-site`);
  expect(site).toBeChecked();
  expect(site).toBeDisabled();
  expect(site).toHaveAccessibleDescription('Always on for On-site');
  fireEvent.click(site);
  const chat = await box(`${hidden}: Telegram`);
  expect(chat).toBeEnabled();
  fireEvent.click(chat);
  await waitFor(() =>
    expect(axiosInstance.post).toHaveBeenCalledWith(
      '/voting-center/notification-preferences',
      expect.objectContaining({
        event: 'note-hidden',
        channel: 'telegram',
        enabled: false,
      }),
    ),
  );
  expect(axiosInstance.post).toHaveBeenCalledTimes(1);
  await expectNoAxeViolations(container);
});

test('saves a change for the verified identity and keeps it on screen', async () => {
  mount();
  fireEvent.click(await box(`${vote}: Telegram`));
  await waitFor(() =>
    expect(axiosInstance.post).toHaveBeenCalledWith(
      '/voting-center/notification-preferences',
      {
        event: 'followed-drep-vote',
        channel: 'telegram',
        enabled: false,
        role: 'delegator',
        credential: 'owner-a',
        locale: 'en',
      },
    ),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('checkbox', { name: `${vote}: Telegram` }),
    ).not.toBeChecked(),
  );
  expect(screen.queryByRole('alert')).toBeNull();
});

test('puts the choice back and says why when saving fails', async () => {
  vi.mocked(axiosInstance.post).mockRejectedValue({
    isAxiosError: true,
    response: { status: 500 },
  });
  mount();
  fireEvent.click(await box(`${action}: On-site`));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not save your change. Try again.',
  );
  expect(
    screen.getByRole('checkbox', { name: `${action}: On-site` }),
  ).not.toBeChecked();
});

test('asks for the governance session again when the API refuses it', async () => {
  vi.mocked(axiosInstance.post).mockRejectedValue({
    isAxiosError: true,
    response: { status: 409 },
  });
  mount();
  fireEvent.click(await box(`${vote}: On-site`));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your governance session expired or changed.',
  );
});

test('offers only the inbox column until a chat channel is connected', async () => {
  telegram.data = { enabled: true, connected: false, pending: 0, failed: 0 };
  mount();
  await box(`${vote}: On-site`);
  expect(screen.queryByRole('columnheader', { name: /Telegram/ })).toBeNull();
  expect(
    screen.getByText(
      'Connect Telegram, Discord, Signal, email or your browser to send these outside 1694.io.',
    ),
  ).toBeInTheDocument();
});

test('marks the Telegram column when deliveries have failed', async () => {
  telegram.data = { enabled: true, connected: true, pending: 0, failed: 3 };
  mount();
  await box(`${vote}: Telegram`);
  expect(
    screen.getByRole('columnheader', { name: /Telegram/ }),
  ).toHaveTextContent('Relink');
});

test('reports a load failure and retries on request', async () => {
  vi.mocked(axiosInstance.get).mockRejectedValueOnce(new Error('down'));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not load your preferences.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await box(`${vote}: On-site`)).toBeChecked();
});

test('adds a Discord column once Discord is connected and saves it', async () => {
  telegram.data = { enabled: true, connected: false, pending: 0, failed: 0 };
  discord.data = { enabled: true, connected: true, pending: 0, failed: 0 };
  mount();
  fireEvent.click(await box(`${vote}: Discord`));
  await waitFor(() =>
    expect(axiosInstance.post).toHaveBeenCalledWith(
      '/voting-center/notification-preferences',
      expect.objectContaining({
        event: 'followed-drep-vote',
        channel: 'discord',
        enabled: false,
      }),
    ),
  );
  expect(
    screen.queryByRole('columnheader', { name: /Telegram/ }),
  ).not.toBeInTheDocument();
});
