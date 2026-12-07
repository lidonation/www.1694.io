import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  HydrationBoundary,
  dehydrate,
} from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { HomeOpening } from '@/components/home/HomeOpening';
import { homeMetricsFixture } from '../fixtures/homeMetrics';
import { metricsQueryKeyFor } from '../../../types/metrics';
import { renderUi } from './ui/helpers';
const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getGeneralMetrics', () => ({
  getMetrics: request,
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));

test.each(['outage', 'malformed'] as const)(
  'seeded figures survive hydration and %s refresh, then update atomically on retry',
  async (failure) => {
    request.mockReset();
    const seed = new QueryClient();
    seed.setQueryData(metricsQueryKeyFor('home'), {
      ...homeMetricsFixture,
      updatedAt: '2020-01-01T00:00:00Z',
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { unmount } = renderUi(
      <QueryClientProvider client={client}>
        <HydrationBoundary state={dehydrate(seed)}>
          <HomeOpening />
        </HydrationBoundary>
      </QueryClientProvider>,
    );
    expect(screen.getByText('812 / 1,204')).toBeVisible();
    expect(request).not.toHaveBeenCalled();
    if (failure === 'outage')
      request.mockRejectedValueOnce(new Error('offline'));
    else
      request.mockResolvedValueOnce({
        ...homeMetricsFixture,
        treasury: { balance: -1 },
      });
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('We could not load'),
    );
    expect(screen.getByText('812 / 1,204')).toBeVisible();
    expect(screen.getAllByRole('button', { name: /again/ })).toHaveLength(1);
    request.mockResolvedValueOnce({
      ...homeMetricsFixture,
      totalActiveDReps: 813,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('813 / 1,204')).toBeVisible());
    expect(request).toHaveBeenCalledWith('home');
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
    client.clear();
    seed.clear();
  },
);

test('a server failure is an error until a real successful client response replaces it', async () => {
  request.mockReset();
  let recover!: (data: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        recover = resolve;
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { unmount } = renderUi(
    <QueryClientProvider client={client}>
      <HomeOpening initialUnavailable />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('We could not load');
  expect(screen.queryByText('Loading governance outlook…')).toBeNull();
  recover(homeMetricsFixture);
  await waitFor(() => expect(screen.getByText('812 / 1,204')).toBeVisible());
  expect(screen.queryByRole('alert')).toBeNull();
  unmount();
  client.clear();
});
