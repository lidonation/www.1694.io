import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationSubscriptions } from '@/components/molecules/NotificationSubscriptions';
import { renderUi } from './ui/helpers';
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
const initial = {
  data: { role: 'drep', credential: 'owner-a', enabled: true, items: [] },
};
function mount() {
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NotificationSubscriptions session={session} />
    </QueryClientProvider>,
  );
}
test.each([401, 403, 409])(
  'session failure %s shows verification guidance, never success',
  async (status) => {
    vi.mocked(axiosInstance.get).mockResolvedValue(initial);
    vi.mocked(axiosInstance.post).mockRejectedValue({
      isAxiosError: true,
      response: { status },
    });
    mount();
    fireEvent.input(await screen.findByRole('textbox'), {
      target: { value: 'drep1example' },
    });
    expect(screen.queryByText(/Preview: delivery/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your governance session expired or changed.',
    );
    expect(axiosInstance.post).toHaveBeenLastCalledWith(
      '/voting-center/subscriptions',
      {
        drep: 'drep1example',
        role: session.role,
        credential: session.credential,
        locale: 'en',
      },
    );
    expect(
      screen.queryByText('On-site subscription preference saved.'),
    ).not.toBeInTheDocument();
  },
);
test('saved changes with failed refresh are not mislabeled as failed writes', async () => {
  vi.mocked(axiosInstance.get)
    .mockResolvedValueOnce(initial)
    .mockRejectedValue(new Error('offline'));
  vi.mocked(axiosInstance.post).mockResolvedValue({});
  mount();
  fireEvent.input(await screen.findByRole('textbox'), {
    target: { value: 'drep1example' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
  expect(
    await screen.findByText(
      'Your change was saved, but we could not refresh the list. Retry subscriptions.',
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Retry subscriptions' }),
  ).toBeVisible();
});
test('a refused new DRep at the subscription limit explains the limit', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue(initial);
  vi.mocked(axiosInstance.post).mockRejectedValue({
    isAxiosError: true,
    response: { status: 422 },
  });
  mount();
  fireEvent.input(await screen.findByRole('textbox'), {
    target: { value: 'drep1example' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'You have reached the DRep subscription limit.',
  );
});
