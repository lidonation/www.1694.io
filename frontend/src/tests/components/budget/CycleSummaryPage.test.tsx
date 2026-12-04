import { render, screen, waitFor, within } from '@testing-library/react';
import { test, expect, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import axiosInstance from '@/services/axiosInstance';
import previewIntersect from '@/tests/fixtures/cycleSummary.preview-intersect.json';
import { closed } from '@/tests/fixtures/cycleSummary';
import list from '../../../../cypress/fixtures/cycle-proposal-list.json';
import messages from '../../../../messages/en.json';
import catalogue from '../../../../../backend/src/funding-groups/data/catalogue.json';
const nav = vi.hoisted(() => ({
  address: 'group=intersect&cycle=2025-cardano-budget',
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

test('deployed Intersect response renders all four cards and shares one summary read across list filters', async () => {
  const get = vi.mocked(axiosInstance.get);
  get.mockImplementation(async (url) => {
    if (url === '/funding-groups')
      return {
        data: [
          {
            ...catalogue.groups[0],
            slug: 'intersect',
            name: 'Intersect',
            defaultCycle: '2025-cardano-budget',
            fundingModel: 'per-proposal',
            cycles: [
              {
                slug: '2025-cardano-budget',
                label: '2025-cardano-budget',
                state: 'closed',
                position: 0,
                hasRecords: true,
              },
            ],
            filters: [],
            mechanism: { kind: 'drep-poll' },
          },
        ],
      };
    if (String(url).endsWith('/summary')) return { data: previewIntersect };
    if (String(url).endsWith('/cycles/2025-cardano-budget'))
      return {
        data: {
          cycle: { ...catalogue.cycles[0], slug: '2025-cardano-budget' },
        },
      };
    if (url === '/actions-proposals/freshness')
      return { data: { final: true, stale: false } };
    return {
      data: {
        ...list,
        group: 'intersect',
        cycle: '2025-cardano-budget',
        data: [],
      },
    };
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
  await waitFor(() => {
    const current = screen.getByRole('region', { name: 'Cycle summary' });
    const reached = within(current)
      .getByRole('heading', { name: 'Reached the chain' })
      .closest('article');
    expect(reached).toHaveTextContent('39 of 194');
  });
  const summary = screen.getByRole('region', { name: 'Cycle summary' });
  const card = (name: string) =>
    within(summary).getByRole('heading', { name }).closest('article')!;
  const assertCards = () => {
    expect(within(summary).getAllByRole('heading', { level: 3 })).toHaveLength(
      4,
    );
    expect(card('Reached the chain')).toHaveTextContent('39 of 194');
    expect(card('Governance outcome')).toHaveTextContent(
      /37 enacted.*2 not ratified.*0 in voting/,
    );
    expect(card('Awarded and distributed')).toHaveTextContent('215,562,262.83');
    expect(card('Awarded and distributed')).toHaveTextContent('270,531,507.00');
    expect(card('Returned to treasury')).toHaveTextContent('23,063,600.00');
    expect(card('Returned to treasury')).toHaveTextContent('2 transactions');
    expect(
      within(summary).queryByText('The figure could not be loaded.'),
    ).toBeNull();
    expect(summary).not.toHaveTextContent('—');
  };
  assertCards();
  const readDates = [...summary.querySelectorAll('time')].map((time) =>
    time.getAttribute('datetime'),
  );
  expect(readDates.length).toBeGreaterThan(0);
  expect(new Set(readDates)).toEqual(new Set(['2026-11-19']));
  const initialSummary = summary.textContent;
  const reads = () =>
    get.mock.calls.filter(([url]) => String(url).endsWith('/summary'));
  expect(reads()).toHaveLength(1);
  for (const extra of [
    'search=hello',
    'search=hello&onchain=linked',
    'search=hello&onchain=linked&categories=core&page=2',
  ]) {
    nav.address = `group=intersect&cycle=2025-cardano-budget&${extra}`;
    rerender(view());
    await waitFor(() =>
      expect(
        get.mock.calls.some(
          ([url, options]) =>
            url === '/actions-proposals' &&
            [...new URLSearchParams(extra)].every(
              ([key, value]) =>
                String(
                  (options?.params as Record<string, unknown> | undefined)?.[
                    key
                  ],
                ) === value,
            ),
        ),
      ).toBe(true),
    );
    assertCards();
    expect(summary.textContent).toBe(initialSummary);
    expect(reads()).toHaveLength(1);
  }
  expect(reads()[0][0]).toBe(
    '/funding-groups/intersect/cycles/2025-cardano-budget/summary',
  );
  expect(reads()[0][1]).not.toHaveProperty('params');
  expect(
    get.mock.calls.filter(([url]) =>
      String(url).endsWith('/cycles/2025-cardano-budget'),
    ),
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
              {
                slug: '2025',
                label: '2025',
                state: 'closed',
                position: 1,
                hasRecords: true,
              },
              {
                slug: '2024',
                label: '2024',
                state: 'closed',
                position: 0,
                hasRecords: true,
              },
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
  await waitFor(() =>
    expect(get.mock.calls.map(([url]) => String(url))).toContain(
      '/funding-groups/intersect/cycles/2025/summary',
    ),
  );
  const urls = get.mock.calls.map(([url]) => String(url));
  expect(urls).toContain('/funding-groups/intersect/cycles/2025/summary');
  expect(urls.filter((url) => url.includes('/cycles/2024'))).toEqual([]);
});
