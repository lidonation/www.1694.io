import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import axios from '@/services/axiosInstance';
import { closed, open } from '@/tests/fixtures/cycleSummary';
import list from '../../../../cypress/fixtures/cycle-proposal-list.json';
import messages from '../../../../messages/en.json';
import catalogue from '../../../../../backend/src/funding-groups/data/catalogue.json';
import type {
  FundingGroup,
  FundingCycle,
  ProposalFrameSeed,
} from '@/lib/fundingGroups';
import { expectNoAxeViolations } from '../ui/helpers';

const nav = vi.hoisted(() => ({
  address: 'group=intersect&cycle=2025',
  replace: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
      governanceActionView: '1694',
    },
  }),
}));
let cycle: FundingCycle;
let frameSeed: ProposalFrameSeed | undefined;
let mandateAction: { availability: 'unreadable' } | null = null;
let group: FundingGroup;
let failedList = false;
let failedSummary = false;
let empty = false;
let stale = false;
let readAt = '2000-01-01';
const result = (page = 1) => ({
  ...list,
  group: 'intersect',
  cycle: '2025',
  current_page: page,
  last_page: 2,
  total: empty ? 0 : 24,
  cardContext: {
    groupName: 'Intersect',
    cycleLabel: '2025',
    cycleState: cycle.state,
    mechanism: 'drep-poll',
    hasAwardReports: false,
    programmeRecord: null,
  },
  data: empty
    ? []
    : [
        {
          ...list.data[0],
          id: String(page),
          title: `Proposal page ${page}`,
          cycle: '2025',
          poll: { proposalId: String(page), yesShare: 75, responses: 4 },
        },
      ],
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function view() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const ui = () => (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <ProposalsPage seed={frameSeed} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  return { ...render(ui()), client, ui };
}
beforeEach(() => {
  nav.address = 'group=intersect&cycle=2025';
  nav.replace.mockClear();
  nav.push.mockClear();
  frameSeed = undefined;
  mandateAction = null;
  failedList = false;
  failedSummary = false;
  empty = false;
  stale = false;
  readAt = '2000-01-01';
  cycle = {
    ...catalogue.cycles[0],
    slug: '2025',
    label: '2025',
    state: 'closed',
    snapshot: {
      id: 'snapshot-1',
      epoch: 600,
      capturedAt: '2026-11-19',
      source: 'Ledger',
    },
  } as FundingCycle;
  group = {
    ...catalogue.groups[0],
    name: 'Intersect',
    slug: 'intersect',
    defaultCycle: '2025',
    cycles: [
      {
        slug: '2025',
        label: '2025',
        state: 'closed',
        position: 1,
        hasRecords: true,
      },
    ],
    filters: [
      {
        key: 'track',
        label: 'Track',
        values: [{ value: 'core', label: 'Core' }],
      },
    ],
  } as FundingGroup;
  vi.mocked(axios.get)
    .mockReset()
    .mockImplementation(async (url, config) => {
      if (url === '/funding-groups') return { data: [group] };
      if (String(url).endsWith('/summary')) {
        if (failedSummary) throw Error('summary down');
        return {
          data: cycle.state === 'open' ? { ...open, cycle: '2025' } : closed,
        };
      }
      if (String(url).includes('/cycles/'))
        return { data: { group, cycle, mandateAction } };
      if (url === '/actions-proposals/freshness')
        return { data: { final: cycle.state === 'closed', stale, readAt } };
      if (String(url).endsWith('/poll/tally'))
        return {
          data: {
            proposalId: '1',
            pollId: 'poll-1',
            state: 'live',
            snapshot: null,
            shareBasis: 'known_power',
            totalPowerAda: '100',
            yes: {
              count: 3,
              powerAda: '75',
              sharePercent: '75',
              unknownPowerCount: 0,
            },
            no: {
              count: 1,
              powerAda: '25',
              sharePercent: '25',
              unknownPowerCount: 0,
            },
            responders: [],
          },
        };
      if (failedList) throw Error('list down');
      return {
        data: result(
          Number(
            (config?.params as Record<string, string> | undefined)?.page,
          ) || 1,
        ),
      };
    });
});

test('first load keeps the toolbar and mirrors the group, four summary cards and twelve cards', async () => {
  vi.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
  const { container } = view();
  expect(
    screen.getByRole('searchbox', { name: 'Search proposals' }),
  ).toBeVisible();
  expect(
    container.querySelector('[data-slot="group-loading"] [data-skeleton]'),
  ).not.toBeNull();
  expect(
    container.querySelectorAll(
      '[data-slot="proposal-cards"] [data-proposal-skeleton]',
    ),
  ).toHaveLength(12);
  expect(
    container.querySelectorAll(
      '[data-cycle-summary-grid] article [data-skeleton]',
    ),
  ).toHaveLength(4);
  expect(screen.getByText('Loading proposals…')).toHaveAttribute(
    'role',
    'status',
  );
});

test('no matches names discovery filters; clearing retains cycle and summary', async () => {
  empty = true;
  nav.address += '&search=missing&onchain=linked&track=core';
  view();
  const panel = await screen.findByRole('heading', {
    name: 'No proposals match',
  });
  expect(panel.parentElement).toHaveTextContent('missing');
  expect(panel.parentElement).toHaveTextContent(
    'On chain: Linked to an action',
  );
  expect(panel.parentElement).toHaveTextContent('Track: Core');
  expect(
    screen.getByRole('status', { name: 'Proposal results' }),
  ).toHaveTextContent('0 proposals');
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: 'Cycle summary' }),
    ).toHaveTextContent('39'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await waitFor(() =>
    expect(nav.replace).toHaveBeenLastCalledWith(
      '?group=intersect&cycle=2025&page=1',
      { scroll: false },
    ),
  );
});

test('a failed list retains successful summary and group, and Try again recovers', async () => {
  failedList = true;
  view();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Proposals could not be loaded',
  );
  expect(screen.getByRole('region', { name: 'Intersect' })).toBeVisible();
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: 'Cycle summary' }),
    ).toHaveTextContent('39'),
  );
  failedList = false;
  fireEvent.click(retry);
  expect(
    await screen.findByRole('heading', { name: 'Proposal page 1' }),
  ).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a failed summary blanks four figures and leaves the list usable', async () => {
  failedSummary = true;
  view();
  expect(
    await screen.findByRole('heading', { name: 'Proposal page 1' }),
  ).toBeVisible();
  const summary = screen.getByRole('region', { name: 'Cycle summary' });
  await waitFor(() =>
    expect(within(summary).getAllByText('—')).toHaveLength(4),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Summary unavailable');
});

test.each(['closed-stale', 'open-stale', 'open-old'])(
  'freshness %s is server-controlled and only open cycles warn',
  async (state) => {
    cycle.state = state.startsWith('closed') ? 'closed' : 'open';
    group.cycles[0].state = cycle.state;
    stale = state !== 'open-old';
    view();
    await screen.findByRole('heading', { name: 'Proposal page 1' });
    await waitFor(() =>
      expect(
        vi
          .mocked(axios.get)
          .mock.calls.some(([url]) => url === '/actions-proposals/freshness'),
      ).toBe(true),
    );
    if (state === 'open-stale') {
      const title = await screen.findByText('Data may be stale');
      expect(title.parentElement).toHaveTextContent('2000');
      expect(title.parentElement).toHaveTextContent(cycle.sources[0].label);
    } else expect(screen.queryByText('Data may be stale')).toBeNull();
  },
);

test('an empty open cycle explains there are no records yet, not no matches', async () => {
  cycle.state = 'open';
  group.cycles[0].state = 'open';
  group.cycles[0].hasRecords = false;
  empty = true;
  view();
  expect(
    await screen.findByRole('heading', { name: 'No records yet' }),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
});

test('closed snapshot pending is stated on group and every poll; no live share leaks', async () => {
  cycle.snapshot = null;
  const { container } = view();
  await screen.findByRole('heading', { name: 'Proposal page 1' });
  expect(await screen.findByText('Final shares pending')).toBeVisible();
  expect(container.querySelector('[data-slot="group-card"]')).toHaveTextContent(
    'The voting-power snapshot has not been recorded',
  );
  expect(container.querySelector('[data-testid="poll-result"] svg')).toBeNull();
  expect(screen.queryByText('Yes 75%')).toBeNull();
});

test('next-page loading keeps cards and pager, then focuses the first new card and announces page', async () => {
  const { rerender, ui } = view();
  await screen.findByRole('heading', { name: 'Proposal page 1' });
  const pending = deferred<{ data: ReturnType<typeof result> }>();
  const get = vi.mocked(axios.get);
  const original = get.getMockImplementation()!;
  get.mockImplementation((url, config) =>
    url === '/actions-proposals' &&
    (config?.params as Record<string, string> | undefined)?.page === '2'
      ? pending.promise
      : original(url, config),
  );
  nav.address += '&page=2';
  rerender(ui());
  expect(
    screen.getByRole('heading', { name: 'Proposal page 1' }),
  ).toBeVisible();
  expect(
    screen.getByRole('status', { name: 'Proposal results' }),
  ).toHaveTextContent('Loading page 2');
  expect(
    screen.getByRole('navigation', { name: 'Proposal pages' }).parentElement,
  ).toHaveAttribute('aria-busy', 'true');
  expect(nav.replace).not.toHaveBeenCalled();
  await act(async () => pending.resolve({ data: result(2) }));
  await screen.findByRole('heading', { name: 'Proposal page 2' });
  await waitFor(() =>
    expect(
      screen.getByRole('link', { name: 'View proposal: Proposal page 2' }),
    ).toHaveFocus(),
  );
  expect(
    screen.getByRole('status', { name: 'Proposal results' }),
  ).toHaveTextContent('Page 2 loaded');
});

test.each(
  ['light', 'dark'].flatMap((theme) =>
    [
      'loading',
      'no-matches',
      'failure',
      'stale',
      'no-records',
      'pending',
      'open',
    ].map((state) => ({ theme, state })),
  ),
)('accessible $state semantics in $theme theme', async ({ theme, state }) => {
  empty = state === 'no-matches' || state === 'no-records';
  failedList = state === 'failure';
  stale = state === 'stale';
  if (['stale', 'no-records', 'open'].includes(state)) {
    cycle.state = 'open';
    group.cycles[0].state = 'open';
  }
  if (state === 'no-records') group.cycles[0].hasRecords = false;
  if (state === 'pending') cycle.snapshot = null;
  if (state === 'loading')
    vi.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
  const { container } = view();
  container.dataset.theme = theme;
  if (state === 'loading') await screen.findByText('Loading proposals…');
  else if (state === 'no-matches')
    await screen.findByRole('heading', { name: 'No proposals match' });
  else if (state === 'failure')
    await screen.findByRole('button', { name: 'Try again' });
  else if (state === 'stale') await screen.findByText('Data may be stale');
  else if (state === 'no-records')
    await screen.findByRole('heading', { name: 'No records yet' });
  else if (state === 'pending') await screen.findByText('Final shares pending');
  else await screen.findByText('Yes 75%');
  await expectNoAxeViolations(container);
  const agent = createAgent();
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  expect(controls.length).toBeGreaterThan(0);
  for (const entry of controls)
    expect(entry.label, entry.component).toBeTruthy();
});

test('an open cycle has four open summary cards, live polls and no mandate card', async () => {
  mandateAction = { availability: 'unreadable' };
  cycle.state = 'open';
  group.cycles[0].state = 'open';
  const { container } = view();
  const summary = await screen.findByRole('region', { name: 'Cycle summary' });
  await waitFor(() =>
    expect(within(summary).getAllByRole('heading', { level: 3 })).toHaveLength(
      4,
    ),
  );
  expect(await screen.findByText('Yes 75%')).toBeVisible();
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: 'Cycle summary' }),
    ).toHaveTextContent('25'),
  );
  expect(
    screen.getByRole('region', { name: 'Cycle summary' }),
  ).toHaveTextContent('Proposals submitted');
  expect(screen.queryByRole('heading', { name: 'Mandate action' })).toBeNull();
  expect(container.querySelector('[data-slot="group-card"]')).toHaveTextContent(
    'Open',
  );
});

test('a closed non-poll group never claims it is waiting for a poll snapshot', async () => {
  group.mechanism = { kind: 'committee' };
  cycle.snapshot = null;
  view();
  await screen.findByRole('heading', { name: 'Proposal page 1' });
  expect(
    screen.queryByText(/The voting-power snapshot has not been recorded/),
  ).toBeNull();
});

test('focus waits for the browser read rather than a provisional server page seed', async () => {
  const { rerender, ui } = view();
  await screen.findByRole('heading', { name: 'Proposal page 1' });
  const pending = deferred<{ data: ReturnType<typeof result> }>();
  const get = vi.mocked(axios.get);
  const original = get.getMockImplementation()!;
  get.mockImplementation((url, config) =>
    url === '/actions-proposals' &&
    (config?.params as Record<string, string> | undefined)?.page === '2'
      ? pending.promise
      : original(url, config),
  );
  nav.address += '&page=2';
  const server = result(2);
  frameSeed = {
    query: nav.address,
    result: {
      ...server,
      data: [
        {
          ...server.data[0],
          title: 'Provisional server card',
          id: 'server-card',
        },
      ],
    },
  } as ProposalFrameSeed;
  rerender(ui());
  const provisional = await screen.findByRole('link', {
    name: 'View proposal: Provisional server card',
  });
  expect(provisional).not.toHaveFocus();
  await act(async () => pending.resolve({ data: result(2) }));
  await waitFor(() =>
    expect(
      screen.getByRole('link', { name: 'View proposal: Proposal page 2' }),
    ).toHaveFocus(),
  );
});
