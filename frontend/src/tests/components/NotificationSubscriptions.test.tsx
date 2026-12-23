import {
  act,
  fireEvent,
  screen,
  waitFor,
  render,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { NotificationSubscriptions } from '@/components/molecules/NotificationSubscriptions';
import { expectNoAxeViolations } from './ui/helpers';
import type { GovernanceSession } from '@/auth/governanceSession';
import axiosInstance from '@/services/axiosInstance';

vi.mock('@/hooks/useChatNotifications', async (original) => ({
  ...(await original<typeof import('@/hooks/useChatNotifications')>()),
  useChatNotifications: () => ({
    data: { enabled: false },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  updateChatNotifications: vi.fn(),
}));
// The preference grid has its own tests; here it would answer the same mocked requests.
vi.mock('@/components/notifications/NotificationPreferenceGrid', () => ({
  NotificationPreferenceGrid: () => null,
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
const session = { role: 'drep', credential: 'owner-a' } as GovernanceSession;
const followed = 'drep1example';
function response(
  owner = session,
  items: { drep: string; name?: string | null }[] = [],
) {
  return {
    data: {
      role: owner.role,
      credential: owner.credential,
      enabled: false,
      items,
    },
  };
}
function mount(owner: GovernanceSession | null = session) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (value: GovernanceSession | null) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <NotificationSubscriptions session={value} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  return { ...render(tree(owner)), tree, client };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(axiosInstance.get).mockResolvedValue(response());
  vi.mocked(axiosInstance.post).mockResolvedValue({});
});
test('requires a verified session and never claims Telegram is connected', () => {
  mount(null);
  expect(
    screen.getByRole('heading', { name: 'Confirm your wallet' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Confirm with wallet' }),
  ).toBeVisible();
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(axiosInstance.get).not.toHaveBeenCalled();
});
test('agent can enter a DRep; submit and remove use verified-session endpoints', async () => {
  mount();
  await screen.findByText('No DRep subscriptions yet.');
  expect(
    screen.getByText(
      'Preview: delivery is not enabled. You can save preferences for later.',
    ),
  ).toBeVisible();
  const agent = createAgent();
  const ref = agent
    .snapshot()
    .find(
      (item) => item.component === 'input' && item.label === 'DRep ID',
    )!.ref;
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref, action: 'setValue', args: [followed] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  vi.mocked(axiosInstance.get).mockResolvedValue(
    response(session, [{ drep: followed }]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
  await screen.findByText('On-site subscription preference saved.');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/subscriptions',
    {
      drep: followed,
      role: session.role,
      credential: session.credential,
      locale: 'en',
    },
  );
  vi.mocked(axiosInstance.get).mockResolvedValue(response());
  fireEvent.click(screen.getByRole('button', { name: `Unfollow ${followed}` }));
  await screen.findByText('Subscription removed.');
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/subscriptions/remove',
    {
      drep: followed,
      role: session.role,
      credential: session.credential,
      locale: 'en',
    },
  );
  await expectNoAxeViolations(
    screen.getByRole('heading', { name: 'Following' }).closest('section')!,
  );
});
test('refuses another identity response and can retry', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    response({ ...session, credential: 'other' }, [{ drep: followed }]),
  );
  mount();
  await screen.findByRole('alert');
  expect(screen.queryByText(followed)).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  vi.mocked(axiosInstance.get).mockResolvedValue(response());
  fireEvent.click(screen.getByRole('button', { name: 'Retry subscriptions' }));
  await screen.findByRole('textbox', { name: 'DRep ID' });
});
test('pending and failed writes do not report saved subscriptions', async () => {
  let reject!: (error: Error) => void;
  vi.mocked(axiosInstance.post).mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  mount();
  fireEvent.input(await screen.findByRole('textbox', { name: 'DRep ID' }), {
    target: { value: followed },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
  await waitFor(() => expect(axiosInstance.post).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'Follow' })).toBeDisabled();
  await act(async () => reject(new Error('offline')));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not save your change. Try again.',
  );
  expect(
    screen.queryByText('On-site subscription preference saved.'),
  ).not.toBeInTheDocument();
});
test('changing identities or signing out hides previous subscriptions immediately', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    response(session, [{ drep: followed }]),
  );
  const view = mount();
  await screen.findByText(followed);
  vi.mocked(axiosInstance.get).mockImplementation(() => new Promise(() => {}));
  view.rerender(view.tree({ ...session, credential: 'owner-b' }));
  expect(screen.queryByText(followed)).not.toBeInTheDocument();
  expect(screen.getByText('Loading subscriptions…')).toBeVisible();
  view.rerender(view.tree(null));
  expect(screen.queryByText(followed)).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test('shows each followed DRep by given name above its ID', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(
    response(session, [
      { drep: followed, name: 'Lido Nation' },
      { drep: 'drep1unnamed', name: null },
    ]),
  );
  mount();
  const list = await screen.findByRole('list', { name: 'Subscribed DReps' });
  expect(list).toHaveTextContent('Lido Nation');
  expect(list).toHaveTextContent(followed);
  expect(list).toHaveTextContent('drep1unnamed');
});
