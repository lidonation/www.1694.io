import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getActionsProposals } from '@/services/requests/getActionsProposals';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../messages/en.json';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(axiosInstance.get);
function wrap(view: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        {view}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
beforeEach(() => vi.clearAllMocks());
describe('#370 browser list reads', () => {
  test('sends canonical group/cycle/search/filter/sort keys without legacy s or an unbounded page size', async () => {
    get.mockResolvedValue({ data: { data: [] } });
    const query = {
      group: 'amaru',
      cycle: 'round-1',
      search: 'name',
      sort: 'budget',
      order: 'asc',
      onchain: 'linked',
      categories: 'Core',
      page: '2',
    };
    await getActionsProposals(query);
    expect(get).toHaveBeenCalledWith('/actions-proposals', { params: query });
  });
  test('downloads server CSV once, preserving filters but excluding pagination', async () => {
    get.mockResolvedValue({
      data: new Blob(['title\r\nrow\r\n']),
      headers: {},
    });
    const create = vi.fn(() => 'blob:csv');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: create,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    wrap(
      <ProposalDownloadButton
        query={{
          group: 'intersect',
          cycle: 'round-1',
          search: 'Core',
          page: '2',
        }}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Download Proposals (CSV)' }),
    );
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(get).toHaveBeenCalledWith('/actions-proposals/download', {
      params: { group: 'intersect', cycle: 'round-1', search: 'Core' },
      responseType: 'blob',
    });
    expect(create).toHaveBeenCalledOnce();
    click.mockRestore();
  });
  test('download failure is accessible and permits retry', async () => {
    get.mockRejectedValue(new Error('offline'));
    wrap(<ProposalDownloadButton query={{ group: 'amaru' }} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Download Proposals (CSV)' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Download unavailable',
    );
    expect(
      screen.getByRole('button', { name: 'Download Proposals (CSV)' }),
    ).not.toBeDisabled();
  });
});

import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import fixture from '../../cypress/fixtures/cycle-proposal-list.json';
import { createAgent } from '@ui-sdk/react/agent';
import { act } from 'react';
const nav = vi.hoisted(() => ({ address: '', replace: vi.fn() }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: nav.replace }),
}));
const agent = createAgent();
const groups = [
  {
    slug: 'intersect',
    name: 'Intersect',
    cycles: [{ slug: '2025-cardano-budget', label: '2025 Cardano Budget' }],
    filters: [],
    mechanism: { kind: 'drep-poll' },
  },
];
test('page names its controls, preserves a complete submitted search, and canonicalizes scope', async () => {
  nav.address = 'page=2';
  nav.replace.mockClear();
  get.mockImplementation(async (url) => ({
    data:
      url === '/funding-groups'
        ? groups
        : url === '/actions-proposals/freshness'
          ? { final: true, stale: false }
          : { ...fixture, data: [] },
  }));
  wrap(<ProposalsPage />);
  await screen.findByText('This cycle’s record is final.');
  expect(nav.replace).toHaveBeenCalledWith(
    '?page=2&group=intersect&cycle=2025-cardano-budget',
    { scroll: false },
  );
  const components = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const component of components) expect(component.label).toBeTruthy();
  const labels = components.map((entry) => entry.label);
  for (const label of [
    'Search proposals',
    'Group',
    'Cycle',
    'On chain',
    'Sort',
    'Order',
    'Apply search and filters',
    'Download Proposals (CSV)',
  ])
    expect(labels).toContain(label);
  await act(async () => {
    const result = await agent.act({
      steps: [
        {
          ref: 'Search proposals',
          action: 'setValue',
          args: ['Midgard full query'],
        },
      ],
    });
    expect(result.ok).toBe(true);
  });
  fireEvent.submit(screen.getByRole('form', { name: 'Proposal controls' }));
  expect(nav.replace).toHaveBeenLastCalledWith('?search=Midgard+full+query', {
    scroll: false,
  });
});

test.each(['pollYesShare', 'pollResponses', 'alphabetical'])(
  'switching to a non-poll group keeps only compatible sorts (%s)',
  async (sort) => {
    nav.address = `group=intersect&cycle=2025-cardano-budget&sort=${sort}&page=2&categories=Core&search=Midgard`;
    nav.replace.mockClear();
    get.mockImplementation(async (url) => ({
      data:
        url === '/funding-groups'
          ? [
              ...groups,
              {
                slug: 'amaru',
                name: 'Amaru',
                cycles: [],
                filters: [],
                mechanism: { kind: 'committee' },
              },
            ]
          : url === '/actions-proposals/freshness'
            ? { final: true, stale: false }
            : { ...fixture, data: [] },
    }));
    wrap(<ProposalsPage />);
    await screen.findByText('This cycle’s record is final.');
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: 'Group', action: 'setValue', args: ['amaru'] }],
      });
      expect(result.ok).toBe(true);
    });
    const address = new URLSearchParams(nav.replace.mock.lastCall![0].slice(1));
    expect(address.get('group')).toBe('amaru');
    expect(address.get('search')).toBe('Midgard');
    expect(address.has('cycle')).toBe(false);
    expect(address.has('page')).toBe(false);
    expect(address.has('categories')).toBe(false);
    expect(address.get('sort')).toBe(sort === 'alphabetical' ? sort : null);
  },
);
