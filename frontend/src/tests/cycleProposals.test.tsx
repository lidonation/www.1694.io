import { mandate } from './fixtures/mandate';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  getActionsProposals,
  type CycleProposalList,
} from '@/services/requests/getActionsProposals';
import type { ProposalFrameSeed } from '@/lib/fundingGroups';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import axiosInstance from '@/services/axiosInstance';
import previewIntersect from '@/tests/fixtures/cycleSummary.preview-intersect.json';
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
    get.mockResolvedValue({ data: fixture });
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
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Download unavailable',
    );
    expect(
      screen.getByRole('button', { name: 'Download CSV' }),
    ).not.toBeDisabled();
  });
});

import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import fixture from '../../cypress/fixtures/cycle-proposal-list.json';
import { createAgent } from '@ui-sdk/react/agent';
import { act } from 'react';
const nav = vi.hoisted(() => ({
  address: '',
  replace: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
}));
const agent = createAgent();
import catalogue from '../../../backend/src/funding-groups/data/catalogue.json';
import currentCatalogue from '../../../backend/src/funding-groups/data/catalogue-v2.json';
const groups = [
  {
    ...catalogue.groups[0],
    defaultCycle: '2025-cardano-budget',
    slug: 'intersect',
    name: 'Intersect',
    cycles: [
      {
        slug: '2025-cardano-budget',
        label: '2025 Cardano Budget',
        state: 'closed',
        position: 1,
        hasRecords: true,
      },
    ],
    filters: [],
    mechanism: { kind: 'drep-poll' },
  },
];
test('page names its controls, preserves a complete submitted search, and canonicalizes scope', async () => {
  nav.address = 'page=2';
  nav.replace.mockClear();
  nav.push.mockClear();
  get.mockImplementation(async (url) => ({
    data:
      url === '/funding-groups'
        ? [
            ...groups,
            {
              ...currentCatalogue.groups.find((g) => g.slug === 'pragma')!,
              cycles: [],
              defaultCycle: null,
            },
          ]
        : String(url).startsWith('/funding-groups/')
          ? { group: catalogue.groups[0], cycle: catalogue.cycles[0] }
          : url === '/actions-proposals/freshness'
            ? { final: true, stale: false }
            : { ...fixture, data: [] },
  }));
  wrap(<ProposalsPage />);
  await screen.findByRole('heading', { name: 'Intersect', level: 2 });
  expect(nav.replace).toHaveBeenCalledWith(
    '?page=1&group=intersect&cycle=2025-cardano-budget',
    { scroll: false },
  );
  expect(nav.push).not.toHaveBeenCalled();
  const components = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const component of components) expect(component.label).toBeTruthy();
  const labels = components.map((entry) => entry.label);
  for (const label of [
    'Search proposals',
    'Group',
    'Cycle',
    'Sort',
    'Download CSV',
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
  fireEvent.submit(screen.getByRole('search', { name: 'Search proposals' }));
  expect(nav.replace).toHaveBeenLastCalledWith(
    '?page=1&search=Midgard+full+query',
    {
      scroll: false,
    },
  );
});

test.each(['pollYesShare', 'pollResponses', 'alphabetical'])(
  'switching group preserves the shared sort (%s)',
  async (sort) => {
    nav.address = `group=intersect&cycle=2025-cardano-budget&sort=${sort}&page=2&categories=Core&search=Midgard`;
    nav.replace.mockClear();
    nav.push.mockClear();
    get.mockImplementation(async (url) => ({
      data:
        url === '/funding-groups'
          ? [
              ...groups,
              {
                ...catalogue.groups[1],
                defaultCycle: null,
                slug: 'amaru',
                name: 'Amaru',
                cycles: [],
                filters: [],
                mechanism: { kind: 'committee' },
              },
            ]
          : String(url).startsWith('/funding-groups/')
            ? { group: catalogue.groups[0], cycle: catalogue.cycles[0] }
            : url === '/actions-proposals/freshness'
              ? { final: true, stale: false }
              : { ...fixture, data: [] },
    }));
    wrap(<ProposalsPage />);
    await screen.findByRole('heading', { name: 'Intersect', level: 2 });
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: 'Group', action: 'setValue', args: ['amaru'] }],
      });
      expect(result.ok).toBe(true);
    });
    expect(nav.push).toHaveBeenCalledTimes(1);
    const address = new URLSearchParams(nav.push.mock.lastCall![0].slice(1));
    expect(address.get('group')).toBe('amaru');
    expect(address.get('search')).toBe('Midgard');
    expect(address.has('cycle')).toBe(false);
    expect(address.get('page')).toBe('1');
    expect(address.has('categories')).toBe(false);
    expect(address.get('sort')).toBe(sort === 'alphabetical' ? sort : null);
  },
);

test('a server-seeded correction notice survives the normalized address and its refetch', async () => {
  nav.address = 'group=pragma';
  nav.replace.mockClear();
  nav.push.mockClear();
  get.mockImplementation(async (url) => ({
    data:
      url === '/funding-groups'
        ? groups
        : String(url).startsWith('/funding-groups/')
          ? { group: catalogue.groups[0], cycle: catalogue.cycles[0] }
          : url === '/actions-proposals/freshness'
            ? { final: true, stale: false }
            : fixture,
  }));
  const seed = {
    query: 'group=pragma',
    groups,
    result: {
      ...fixture,
      corrections: { group: 'pragma' },
    } as CycleProposalList,
  } as ProposalFrameSeed;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = () => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <ProposalsPage seed={seed} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(tree());
  expect(screen.getByText(/Unknown group “pragma”/)).toBeVisible();
  await waitFor(() =>
    expect(nav.replace).toHaveBeenCalledWith(
      '?group=intersect&cycle=2025-cardano-budget',
      { scroll: false },
    ),
  );
  expect(nav.push).not.toHaveBeenCalled();
  nav.address = 'group=intersect&cycle=2025-cardano-budget';
  view.rerender(tree());
  await screen.findByRole('heading', { name: 'Intersect', level: 2 });
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/actions-proposals', expect.anything()),
  );
  expect(screen.getByText(/Unknown group “pragma”/)).toBeVisible();
});

test('#378 renders the programme panel even when AlphaGrowth has no dated cycle or rows', async () => {
  nav.address = 'group=alphagrowth';
  get.mockImplementation(async (url) => ({
    data:
      url === '/funding-groups'
        ? [
            {
              ...groups[0],
              slug: 'alphagrowth',
              name: 'AlphaGrowth',
              cycles: [],
              mechanism: { kind: 'operating-group' },
            },
          ]
        : {
            ...fixture,
            group: 'alphagrowth',
            groupName: 'AlphaGrowth',
            cycle: null,
            data: [],
            recordState: 'no-cycle',
            cardContext: {
              groupName: 'AlphaGrowth',
              cycleLabel: null,
              cycleState: null,
              mechanism: 'operating-group',
              hasAwardReports: false,
              programmeRecord: {
                label: 'Cardano PRIME',
                url: 'https://alphagrowth.io/cardano-prime/',
              },
            },
          },
  }));
  wrap(<ProposalsPage />);
  expect(
    await screen.findByText('AlphaGrowth has published no awards.'),
  ).toBeVisible();
  expect(
    within(
      screen.getByRole('region', { name: 'Proposal records' }),
    ).queryByText('No source-dated cycle is published for this group yet.'),
  ).toBeNull();
  expect(screen.getByRole('link', { name: /Cardano PRIME/ })).toHaveAttribute(
    'href',
    'https://alphagrowth.io/cardano-prime/',
  );
});
test.each([
  ['loaded', false],
  ['unavailable', true],
])(
  'a search with no matches in an operating group that has grants never says it published none: groups %s',
  async (_, menuFails) => {
    nav.address = 'group=alphagrowth&search=zzz';
    get.mockImplementation(async (url) => {
      if (menuFails && url === '/funding-groups')
        throw new Error('unavailable');
      if (String(url).startsWith('/funding-groups/'))
        return {
          data: { group: catalogue.groups[0], cycle: catalogue.cycles[0] },
        };
      return {
        data:
          url === '/funding-groups'
            ? [
                {
                  ...groups[0],
                  slug: 'alphagrowth',
                  name: 'AlphaGrowth',
                  cycles: [{ ...groups[0].cycles[0], hasRecords: true }],
                  mechanism: { kind: 'operating-group' },
                },
              ]
            : {
                ...fixture,
                group: 'alphagrowth',
                groupName: 'AlphaGrowth',
                cycle: groups[0].cycles[0].slug,
                data: [],
                cardContext: {
                  groupName: 'AlphaGrowth',
                  cycleLabel: groups[0].cycles[0].label,
                  cycleState: 'ongoing',
                  mechanism: 'operating-group',
                  hasAwardReports: false,
                  programmeRecord: null,
                },
              },
      };
    });
    wrap(<ProposalsPage />);
    expect(
      await screen.findByRole('button', { name: 'Clear filters' }),
    ).toBeVisible();
    expect(screen.queryByText(/has published no awards/)).toBeNull();
  },
);
test('CSV stays pending and ignores double activation while sending the complete filtered scope', async () => {
  let finish!: (value: unknown) => void;
  get.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  wrap(
    <ProposalDownloadButton
      query={{
        group: 'intersect',
        cycle: '2025-cardano-budget',
        search: 'Core',
        categories: 'Core,Tools',
        onchain: 'linked',
        sort: 'budget',
        order: 'asc',
        page: '8',
      }}
    />,
  );
  const button = screen.getByRole('button', { name: 'Download CSV' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(get).toHaveBeenCalledTimes(1);
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveTextContent('Preparing download…');
  expect(get).toHaveBeenCalledWith('/actions-proposals/download', {
    params: {
      group: 'intersect',
      cycle: '2025-cardano-budget',
      search: 'Core',
      categories: 'Core,Tools',
      onchain: 'linked',
      sort: 'budget',
      order: 'asc',
    },
    responseType: 'blob',
  });
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  await act(async () => finish({ data: new Blob(['csv']) }));
  expect(click).toHaveBeenCalledOnce();
  expect(button).not.toHaveAttribute('aria-busy');
  click.mockRestore();
});

test('changing discovery state updates the count but keeps the cycle freshness request cached', async () => {
  nav.address = 'group=intersect&cycle=2025-cardano-budget';
  get.mockImplementation(async (url, config) => {
    if (url === '/funding-groups') return { data: groups };
    if (String(url).startsWith('/funding-groups/'))
      return {
        data: { group: catalogue.groups[0], cycle: catalogue.cycles[0] },
      };
    if (url === '/actions-proposals/freshness')
      return { data: { final: true, stale: false } };
    return {
      data: {
        ...fixture,
        data: [],
        total: (config?.params as Record<string, string> | undefined)?.search
          ? 1
          : 39,
      },
    };
  });
  wrap(<ProposalsPage />);
  await screen.findByText('39 proposals with an on-chain record');
  const countFreshness = () =>
    get.mock.calls.filter(([url]) =>
      String(url).startsWith('/funding-groups/')
        ? { group: catalogue.groups[0], cycle: catalogue.cycles[0] }
        : url === '/actions-proposals/freshness',
    ).length;
  const before = countFreshness();
  const detailBefore = get.mock.calls.filter(([url]) =>
    String(url).startsWith('/funding-groups/'),
  ).length;
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Midgard' },
  });
  await screen.findByText('1 proposal with an on-chain record');
  expect(countFreshness()).toBe(before);
  expect(
    get.mock.calls.filter(([url]) => String(url).startsWith('/funding-groups/'))
      .length,
  ).toBe(detailBefore);
  expect(
    screen.getByText(
      '155 submitted proposals did not reach the chain and are not imported yet.',
    ),
  ).toBeInTheDocument();
});

test('cycle details remain mounted while a filtered list request is still pending', async () => {
  nav.address = 'group=intersect&cycle=2025-cardano-budget';
  let finish!: (value: unknown) => void;
  get.mockImplementation(async (url, config) => {
    if (
      url === '/actions-proposals' &&
      (config?.params as Record<string, string>)?.search
    )
      return new Promise((resolve) => {
        finish = resolve;
      });
    if (String(url).endsWith('/summary')) return { data: previewIntersect };
    if (url === '/funding-groups') return { data: groups };
    if (String(url) === '/funding-groups/intersect/cycles/2025-cardano-budget')
      return {
        data: { group: catalogue.groups[0], cycle: catalogue.cycles[0] },
      };
    if (url === '/actions-proposals/freshness')
      return { data: { final: true, stale: false } };
    return { data: fixture };
  });
  wrap(
    <ProposalsPage
      seed={
        {
          query: nav.address,
          result: fixture as CycleProposalList,
          groups,
          detail: {
            group: catalogue.groups[0],
            cycle: catalogue.cycles[0],
            mandateAction: mandate,
          },
        } as ProposalFrameSeed
      }
    />,
  );
  expect(screen.getByText('The on-chain mandate title')).toBeInTheDocument();
  const before = screen.getByRole('region', { name: 'Intersect' }).textContent;
  const detailReadsBeforeSearch = get.mock.calls.filter(
    ([url]) =>
      String(url) === '/funding-groups/intersect/cycles/2025-cardano-budget',
  ).length;
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'pending' },
  });
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(screen.getByRole('region', { name: 'Intersect' }).textContent).toBe(
    before,
  );
  expect(
    get.mock.calls.filter(
      ([url]) =>
        String(url) === '/funding-groups/intersect/cycles/2025-cardano-budget',
    ),
  ).toHaveLength(detailReadsBeforeSearch);
  expect(screen.getByText('The on-chain mandate title')).toBeInTheDocument();
  expect(
    get.mock.calls.filter(([url]) => String(url).endsWith('/summary')),
  ).toHaveLength(1);
  expect(
    screen.getByRole('region', { name: 'Cycle summary' }),
  ).toHaveTextContent('39 of 194');
  await act(async () => finish({ data: { ...fixture, data: [], total: 0 } }));
});
