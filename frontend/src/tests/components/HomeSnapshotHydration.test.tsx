import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  HydrationBoundary,
  dehydrate,
} from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import {
  GovernanceOutlook,
  GovernanceOutlookPlaceholder,
} from '@/components/home/HomeOpening';
import { HomeActivity } from '@/components/home/HomeActivity';
import { HomeActivityPlaceholder } from '@/components/home/HomeActivityPlaceholder';
import { homeMetricsFixture } from '../fixtures/homeMetrics';
import { homeActivityFixture } from '../fixtures/homeActivity';
import { metricsQueryKeyFor } from '../../../types/metrics';
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { renderUi } from './ui/helpers';
const request = vi.hoisted(() => vi.fn());
const activityRequest = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getGeneralMetrics', () => ({
  getMetrics: request,
}));
vi.mock('@/services/requests/getHomeActivity', () => ({
  getHomeActivity: activityRequest,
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
          <GovernanceOutlook />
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
      <GovernanceOutlook initialUnavailable />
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

test('streaming placeholders render each panel loading shape without touching the query cache', () => {
  request.mockReset();
  activityRequest.mockReset();
  const client = new QueryClient();
  const { container, unmount } = renderUi(
    <QueryClientProvider client={client}>
      <GovernanceOutlookPlaceholder />
      <HomeActivityPlaceholder />
    </QueryClientProvider>,
  );
  expect(screen.getByText('Loading governance outlook…')).toBeVisible();
  expect(
    container.querySelector('[data-home-panel-loading="metrics"]'),
  ).not.toBeNull();
  expect(
    container.querySelector('[data-home-panel-loading="activity"]'),
  ).not.toBeNull();
  // Live-panel hooks stay unique to the streamed content.
  expect(container.querySelector('#governance-outlook')).toBeNull();
  expect(container.querySelector('[data-home-activity]')).toBeNull();
  expect(screen.getByRole('link', { name: /See all activity/ })).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  // A cache entry here would defer the streamed seed's hydration to an effect.
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
  expect(activityRequest).not.toHaveBeenCalled();
  unmount();
  client.clear();
});

test('activity that streams first leaves the outlook its figures in server HTML', () => {
  const seed = new QueryClient();
  seed.setQueryData(metricsQueryKeyFor('home'), homeMetricsFixture);
  const client = new QueryClient();
  const outlook = (
    <HydrationBoundary state={dehydrate(seed)}>
      <GovernanceOutlook />
    </HydrationBoundary>
  );
  const html = renderToString(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <HomeActivity />
        {outlook}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(html).toContain('812 / 1,204');
  expect(html).not.toContain('Loading governance outlook');
  client.clear();
  seed.clear();
});

test('activity observes home metrics without requesting them before the outlook seed', async () => {
  request.mockReset();
  activityRequest.mockReset();
  activityRequest.mockResolvedValue(homeActivityFixture);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { container, unmount } = renderUi(
    <QueryClientProvider client={client}>
      <HomeActivity />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(container.querySelectorAll('[data-entry-id]')).toHaveLength(7),
  );
  expect(screen.queryByText('Current epoch')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  // The outlook seed arriving later turns on the current-epoch marker.
  act(() =>
    client.setQueryData(metricsQueryKeyFor('home'), {
      ...homeMetricsFixture,
      updatedAt: new Date(Date.now() - 1000).toISOString(),
    }),
  );
  await waitFor(() => expect(screen.getByText('Current epoch')).toBeVisible());
  expect(request).not.toHaveBeenCalled();
  unmount();
  client.clear();
});
