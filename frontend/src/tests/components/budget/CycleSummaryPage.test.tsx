import { render, screen, waitFor } from '@testing-library/react';
import { test, expect, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import axiosInstance from '@/services/axiosInstance';
import { closed } from '@/tests/fixtures/cycleSummary';
import list from '../../../../cypress/fixtures/cycle-proposal-list.json';
import messages from '../../../../messages/en.json';
import catalogue from '../../../../../backend/src/funding-groups/data/catalogue.json';
const nav = vi.hoisted(() => ({
  address: 'group=intersect&cycle=2025',
  replace: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: nav.replace }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: { adaAmounts: 'short', dates: 'date' },
  }),
}));

test('real list page shares one summary read between cards and charts while search, onchain and category parameters change', async () => {
  const get = vi.mocked(axiosInstance.get);
  get.mockImplementation(async (url) => {
    if (url === '/funding-groups')
      return {
        data: [
          {
            ...catalogue.groups[0],
            slug: 'intersect',
            name: 'Intersect',
            defaultCycle: '2025',
            fundingModel: 'per-proposal',
            cycles: [{ slug: '2025', label: '2025', state: 'closed' }],
            filters: [],
            mechanism: { kind: 'drep-poll' },
          },
        ],
      };
    if (String(url).endsWith('/summary')) return { data: closed };
    if (String(url).endsWith('/cycles/2025'))
      return { data: { cycle: { ...catalogue.cycles[0], slug: '2025' } } };
    if (url === '/actions-proposals/freshness')
      return { data: { final: true, stale: false } };
    return { data: { ...list, group: 'intersect', cycle: '2025', data: [] } };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = () => (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <ProposalsPage />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const { rerender } = render(view());
  await screen.findByText('39');
  const reads = () =>
    get.mock.calls.filter(([url]) => String(url).endsWith('/summary'));
  expect(reads()).toHaveLength(1);
  for (const extra of [
    'search=hello',
    'search=hello&onchain=linked',
    'search=hello&onchain=linked&categories=core&page=2',
  ]) {
    nav.address = `group=intersect&cycle=2025&${extra}`;
    rerender(view());
    await waitFor(() =>
      expect(
        get.mock.calls.some(
          ([url, options]) =>
            url === '/actions-proposals' &&
            (options?.params as Record<string, string> | undefined)?.search ===
              'hello',
        ),
      ).toBe(true),
    );
    expect(screen.getByText('39')).toBeVisible();
    expect(reads()).toHaveLength(1);
  }
  expect(reads()[0][0]).toBe('/funding-groups/intersect/cycles/2025/summary');
  expect(reads()[0][1]).not.toHaveProperty('params');
  expect(
    get.mock.calls.filter(([url]) => String(url).endsWith('/cycles/2025')),
  ).toHaveLength(1);
});

test('an unknown group resolves the summary to the default group and its default cycle, as the list API does', async () => {
  nav.address = 'group=retired-group&cycle=2024';
  const get = vi.mocked(axiosInstance.get);
  get.mockReset();
  get.mockImplementation(async (url) => {
    if (url === '/funding-groups')
      return {
        data: [
          {
            ...catalogue.groups[0],
            slug: 'intersect',
            name: 'Intersect',
            defaultCycle: '2025',
            fundingModel: 'per-proposal',
            cycles: [
              { slug: '2025', label: '2025', state: 'closed' },
              { slug: '2024', label: '2024', state: 'closed' },
            ],
            filters: [],
            mechanism: { kind: 'drep-poll' },
          },
        ],
      };
    if (String(url).endsWith('/summary')) return { data: closed };
    if (String(url).includes('/cycles/'))
      return { data: { cycle: { ...catalogue.cycles[0], slug: '2025' } } };
    if (url === '/actions-proposals/freshness')
      return { data: { final: true, stale: false } };
    return {
      data: {
        ...list,
        group: 'intersect',
        cycle: '2025',
        corrections: { group: 'retired-group', cycle: '2024' },
        data: [],
      },
    };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <ProposalsPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  await screen.findByText('39');
  const urls = get.mock.calls.map(([url]) => String(url));
  expect(urls).toContain('/funding-groups/intersect/cycles/2025/summary');
  expect(urls.filter((url) => url.includes('/cycles/2024'))).toEqual([]);
});
