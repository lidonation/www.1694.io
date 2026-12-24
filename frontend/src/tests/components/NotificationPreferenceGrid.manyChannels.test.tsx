import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { NotificationPreferenceGrid } from '@/components/notifications/NotificationPreferenceGrid';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';
import { expectNoAxeViolations } from './ui/helpers';

// Seven chat channels plus the inbox: the most the grid is designed to carry.
const extra = vi.hoisted(() =>
  ['telegram', 'discord', 'email', 'push', 'slack', 'matrix', 'signal'].map(
    (channel) => ({
      channel,
      // The browser channel is named by the messages, not by a product.
      name:
        channel === 'push'
          ? 'Browser'
          : channel[0].toUpperCase() + channel.slice(1),
      letter: channel[0].toUpperCase(),
      tile: 'bg-[#333333]',
      link: { hosts: ['example.com'] },
    }),
  ),
);
const linked = vi.hoisted(() => ({ count: 7 }));
vi.mock('@/hooks/useChatNotifications', async (original) => ({
  ...(await original<typeof import('@/hooks/useChatNotifications')>()),
  chatConfig: (channel: string) =>
    extra.find((item) => item.channel === channel),
  useChatChannelStatuses: () =>
    extra.map(({ channel }, index) => ({
      channel,
      data: {
        enabled: true,
        connected: index < linked.count,
        pending: 0,
        failed: 0,
      },
    })),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session = {
  role: 'delegator',
  credential: 'owner-a',
} as GovernanceSession;

beforeEach(() => {
  linked.count = 7;
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: {
      ...session,
      events: [
        {
          event: 'followed-drep-vote',
          channels: Object.fromEntries([
            ['site', true],
            ...extra.map(({ channel }) => [channel, true]),
          ]),
        },
      ],
    },
  });
});

test('fits eight channel columns on a phone: tiles stay, names move to screen readers and tooltips', async () => {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <NotificationPreferenceGrid session={session} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  await screen.findByRole('checkbox', {
    name: 'A DRep you follow votes: Signal',
  });
  const headers = screen.getAllByRole('columnheader');
  expect(headers).toHaveLength(9);
  for (const { name } of extra) {
    const header = headers.find((cell) => cell.textContent?.endsWith(name));
    expect(header).toBeDefined();
    expect(within(header!).getByTitle(name)).toBeInTheDocument();
    expect(within(header!).getByText(name)).toHaveClass('max-tablet:sr-only');
  }
  // No fixed column widths below tablet, so the row fits instead of overflowing.
  expect(headers[1].className).not.toMatch(/(^| )w-28/);
  await expectNoAxeViolations(container);
});

test('moves names out of sight from four columns on, where long labels no longer fit a phone', async () => {
  linked.count = 3;
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <NotificationPreferenceGrid session={session} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  await screen.findByRole('checkbox', {
    name: 'A DRep you follow votes: Telegram',
  });
  const headers = screen.getAllByRole('columnheader');
  expect(headers).toHaveLength(5);
  expect(within(headers[2]).getByText('Telegram')).toHaveClass(
    'max-tablet:sr-only',
  );
});
