import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { BreadcrumbNoticeFrame } from '@/components/ui/BreadcrumbRow';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { VotesTab, VotingRecord } from '@/components/votes/VotesTab';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../messages/en.json';
import {
  VOTES_DREP,
  voteActionId,
  votesPage,
  votesRow,
} from '../fixtures/votes';
import { actionAnchorId } from '@/lib/governanceReference';
import { votesRequest, readVotesState, rationaleKey } from '@/lib/drepVotes';
const nav = vi.hoisted(() => ({ params: '', push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.params),
  usePathname: () => '/en/dreps/id/votes',
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/hooks/useDrepBudgetBallots', () => ({
  useDrepBudgetBallots: () => ({ data: [] }),
}));
const get = vi.mocked(axiosInstance.get);
const agent = createAgent();
const opening = () => ({
  request: votesRequest(readVotesState(new URLSearchParams(nav.params))),
  page: votesPage(3),
  rationales: {},
});
function show(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrap = (content: React.ReactNode) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>{content}</QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(wrap(ui));
  return {
    ...view,
    rerenderContent: (content: React.ReactNode) => view.rerender(wrap(content)),
  };
}
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.setSystemTime(new Date('2026-11-30T10:01:00Z'));
  nav.params = 'page=3';
  vi.clearAllMocks();
  vi.spyOn(window.history, 'replaceState');
  get.mockResolvedValue({ data: { body: { comment: 'Published reason' } } });
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
});
test('page three renders directly, five per page, actions not votes, real locale/filter anchors', () => {
  const clock = vi
    .spyOn(Date, 'now')
    .mockReturnValue(Date.parse('2026-11-30T12:00:00Z'));
  try {
    nav.params = 'page=3&vote=did_not_vote';
    show(<VotesTab drepId={VOTES_DREP} opening={opening()} />);
    expect(screen.getByText('11 governance actions')).toBeInTheDocument();
    expect(screen.getByText('Page 3 of 3 · 5 per page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/en/dreps/id/votes?vote=did_not_vote&page=2',
    );
    expect(get).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
test.each([
  ['Vote', 'Yes', 'vote=yes'],
  ['Action type', 'Info action', 'actionType=info_action'],
  ['Status', 'Voting open', 'status=voting_open'],
])(
  'filter %s writes URL and resets page without moving focus',
  async (label, choice, query) => {
    show(<VotesTab drepId={VOTES_DREP} opening={opening()} />);
    const select = screen.getByRole('combobox', { name: label });
    select.focus();
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: choice }));
    expect(nav.push).toHaveBeenLastCalledWith(
      `/en/dreps/id/votes?${query}&page=1`,
      { scroll: false },
    );
    expect(select).toHaveFocus();
  },
);
test('all required settings are named and discoverable to an agent', async () => {
  show(<VotesTab drepId={VOTES_DREP} opening={opening()} />);
  const entries = agent
    .snapshot()
    .filter((e) => !e.offPage && e.component !== 'more');
  for (const e of entries) expect(e.label).toBeTruthy();
  for (const label of ['Vote', 'Action type', 'Status'])
    expect(entries.map((e) => e.label)).toContain(label);
  for (const [label, value] of [
    ['Vote', 'No'],
    ['Action type', 'Info action'],
    ['Status', 'Expired'],
  ]) {
    const result = await act(() =>
      agent.act({ steps: [{ ref: label, action: 'setValue', args: [value] }] }),
    );
    expect(result.ok, result.error?.message).toBe(true);
  }
});
test('null record is not zero and genuine zero has no divided bar', () => {
  const page = {
    ...votesPage(),
    totals: null,
    totalsReason: 'registration_unavailable' as const,
  };
  const { unmount } = show(<VotingRecord data={page} />);
  expect(screen.getByText(/No counts have been inferred/)).toBeInTheDocument();
  expect(screen.queryByText(/0 votes/)).toBeNull();
  unmount();
  const { container } = show(
    <VotingRecord
      data={{
        ...page,
        totals: {
          yes: 0,
          no: 0,
          abstain: 0,
          didNotVote: 0,
          votes: 0,
          actions: 0,
        },
        totalsReason: 'no_closed_actions',
      }}
    />,
  );
  expect(
    screen.getByText('0 votes on 0 closed governance actions'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-record-bar]')).toBeNull();
});
test('voting record bar splits closed-action votes in proportion', () => {
  const { container } = show(
    <VotingRecord
      data={{
        ...votesPage(),
        totals: {
          yes: 3,
          no: 1,
          abstain: 0,
          didNotVote: 2,
          votes: 4,
          actions: 6,
        },
      }}
    />,
  );
  const bar = container.querySelector('[data-record-bar]');
  expect(bar).toHaveAttribute('aria-hidden', 'true');
  const segments = [...bar!.querySelectorAll('[data-ballot-segment]')];
  expect(segments.map((s) => s.getAttribute('data-ballot-segment'))).toEqual([
    'yes',
    'no',
    'didNotVote',
  ]);
  expect(segments[0]).toHaveStyle({ flexGrow: '3' });
  expect(segments[2]).toHaveClass('bg-border-control', 'rounded-full');
});
test('a vote on an open action is visible but excluded from the closed-action summary', () => {
  nav.params = '';
  const page = {
    ...votesPage(),
    data: [votesRow(3)],
    totalItems: 1,
    totalPages: 1,
    history: 'unverified' as const,
    totals: { yes: 0, no: 0, abstain: 0, didNotVote: 3, votes: 0, actions: 3 },
  };
  show(<VotesTab drepId={VOTES_DREP} opening={{ ...opening(), page }} />);
  expect(
    screen.getByRole('article', { name: 'Governance action 3' }),
  ).toHaveTextContent('Voted Yes');
  expect(
    screen.getByText('0 votes on 3 closed governance actions'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Votes on open actions aren’t included/),
  ).toBeInTheDocument();
});
test('linked target uses atomic page, clears filters, opens rationale, focuses only once', async () => {
  const action = voteActionId(5);
  nav.params = `action=${action}&vote=no&page=99`;
  const page = votesPage(2);
  const seed = {
    request: `action=${action}`,
    location: {
      actionId: action,
      found: true as const,
      currentPage: 2,
      itemsPerPage: 5 as const,
      page,
    },
    rationales: {
      [rationaleKey(page.data[0].rationale!.url, page.data[0].rationale!.hash)]:
        { body: { comment: 'Published reason' } },
    },
  };
  const { rerender } = show(<VotesTab drepId={VOTES_DREP} opening={seed} />);
  const card = screen.getByRole('article', { name: 'Governance action 5' });
  await waitFor(() => expect(card).toHaveFocus());
  expect(window.history.replaceState).toHaveBeenCalledWith(
    window.history.state,
    '',
    `/en/dreps/id/votes?action=${action}&page=2#${actionAnchorId(action)}`,
  );
  expect(card).toHaveTextContent('Show less');
  expect(
    get.mock.calls.some(([path]) => String(path).includes('gov-actions-votes')),
  ).toBe(false);
  const select = screen.getByRole('combobox', { name: 'Vote' });
  select.focus();
  // A parent refresh cannot re-enter the target journey or steal focus.
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <VotesTab drepId={VOTES_DREP} opening={{ ...seed }} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(select).toHaveFocus();
});
test('query failure never renders the empty record message', async () => {
  get.mockRejectedValue(new Error('503'));
  show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'page=3', rationales: {} }}
    />,
  );
  expect(
    await screen.findByText('Could not load governance actions'),
  ).toBeInTheDocument();
  expect(screen.queryByText('No governance actions to show')).toBeNull();
});

test('failed filter keeps successful rows and unfiltered totals for scoped recovery', async () => {
  const view = show(<VotesTab drepId={VOTES_DREP} opening={opening()} />);
  get.mockRejectedValue(new Error('503'));
  nav.params = 'vote=no&page=1';
  view.rerenderContent(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  expect(
    await screen.findByText('Could not refresh the voting record'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('article', { name: 'Governance action 10' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('41 votes on 46 closed governance actions'),
  ).toBeInTheDocument();
});
test('locator failure stays retryable, while confirmed absence has its own recovery', async () => {
  nav.params = `action=${voteActionId(5)}`;
  get.mockRejectedValue(new Error('503'));
  const view = show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  expect(
    await screen.findByText('Could not find the linked action'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Action unavailable')).toBeNull();
  view.unmount();
  get.mockResolvedValue({
    data: {
      actionId: voteActionId(5),
      found: false,
      currentPage: null,
      itemsPerPage: 5,
      page: null,
    },
  });
  show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  expect(await screen.findByText('Action unavailable')).toBeInTheDocument();
});
test('leaving a pending target aborts it and never steals list focus', async () => {
  nav.params = `action=${voteActionId(5)}`;
  const signals: AbortSignal[] = [];
  get.mockImplementation(
    (_path, config) =>
      new Promise((_resolve, reject) => {
        const signal = config!.signal as AbortSignal;
        signals.push(signal);
        signal.addEventListener('abort', () => reject(new Error('cancelled')));
      }),
  );
  const view = show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  await waitFor(() => expect(signals).toHaveLength(1));
  nav.params = 'page=3';
  view.rerenderContent(<VotesTab drepId={VOTES_DREP} opening={opening()} />);
  expect(signals[0].aborted).toBe(true);
  const select = screen.getByRole('combobox', { name: 'Vote' });
  select.focus();
  await act(async () => {});
  expect(select).toHaveFocus();
});

test('unknown source freshness is explicit, never a made-up date or epoch', () => {
  const seed = {
    ...opening(),
    page: { ...votesPage(3), updatedAt: null, epoch: null, chainEpoch: null },
  };
  const frame = (children: React.ReactNode) => (
    <BreadcrumbNoticeFrame trail={<Breadcrumbs items={[{ label: 'DRep' }]} />}>
      {children}
    </BreadcrumbNoticeFrame>
  );
  const { container, rerenderContent } = show(
    frame(<VotesTab drepId={VOTES_DREP} opening={seed} />),
  );
  const notices = container.querySelector<HTMLElement>(
    '[data-breadcrumb-notices]',
  );
  expect(notices).toContainElement(
    screen.getByText(messages.timeline.unknownUpdate),
  );
  expect(notices).toContainElement(screen.getByText(messages.feedback.preview));
  expect(notices?.querySelector('time')).toBeNull();
  expect(
    screen.getByRole('navigation', { name: 'Breadcrumb' }),
  ).not.toContainElement(notices);
  rerenderContent(frame(<p>Another profile tab</p>));
  expect(notices).toBeEmptyDOMElement();
});

test('the reset-styled actions list retains list semantics in Safari', () => {
  const { container } = show(
    <VotesTab drepId={VOTES_DREP} opening={opening()} />,
  );
  expect(container.querySelector('[data-votes-results] > ol')).toHaveAttribute(
    'role',
    'list',
  );
});

test('server outage is visible without eager retry; a successful deduplicated retry restores heading focus', async () => {
  nav.params = 'page=1';
  let finish: (value: unknown) => void;
  get.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'page=1', failed: true, rationales: {} }}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'Could not load governance actions' }),
  ).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
  const retry = screen.getByRole('button', { name: 'Try again' });
  retry.focus();
  fireEvent.click(retry);
  fireEvent.click(retry);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  await act(async () => finish({ data: votesPage() }));
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { level: 2, name: 'Votes' }),
    ).toHaveFocus(),
  );
});

test('obsolete list responses cannot replace the selected page or steal select focus', async () => {
  nav.params = 'page=1';
  const pending: { resolve: (value: unknown) => void; signal: AbortSignal }[] =
    [];
  get.mockImplementation(
    (_path, config) =>
      new Promise((resolve) =>
        pending.push({ resolve, signal: config!.signal as AbortSignal }),
      ),
  );
  const view = show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  await waitFor(() => expect(pending).toHaveLength(1));
  nav.params = 'vote=no&page=2';
  view.rerenderContent(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{ request: 'other', rationales: {} }}
    />,
  );
  await waitFor(() => expect(pending).toHaveLength(2));
  expect(pending[0].signal.aborted).toBe(true);
  const select = screen.getByRole('combobox', { name: 'Vote' });
  select.focus();
  const second = votesPage(2);
  second.data.forEach((row) => (row.rationale = null));
  await act(async () => pending[1].resolve({ data: second }));
  await screen.findByRole('article', { name: 'Governance action 5' });
  await act(async () => pending[0].resolve({ data: votesPage(3) }));
  expect(
    screen.getByRole('article', { name: 'Governance action 5' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('article', { name: 'Governance action 10' }),
  ).toBeNull();
  expect(select).toHaveFocus();
});

test('checking a stale target uses a new atomic page without re-entering target focus', async () => {
  const action = voteActionId(5);
  nav.params = `action=${action}`;
  const page = { ...votesPage(2), updatedAt: '2020-01-01T00:00:00Z' };
  const location = {
    actionId: action,
    found: true as const,
    currentPage: 2,
    itemsPerPage: 5 as const,
    page,
  };
  show(
    <VotesTab
      drepId={VOTES_DREP}
      opening={{
        request: `action=${action}`,
        location,
        rationales: {
          [rationaleKey(
            page.data[0].rationale!.url,
            page.data[0].rationale!.hash,
          )]: { body: { comment: 'Existing reason' } },
        },
      }}
    />,
  );
  await waitFor(() =>
    expect(
      screen.getByRole('article', { name: 'Governance action 5' }),
    ).toHaveFocus(),
  );
  let finish: (value: unknown) => void;
  get.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  const select = screen.getByRole('combobox', { name: 'Vote' });
  select.focus();
  await act(async () =>
    finish({
      data: {
        ...location,
        page: { ...page, updatedAt: new Date().toISOString() },
      },
    }),
  );
  expect(select).toHaveFocus();
  expect(
    get.mock.calls.filter(([path]) => String(path).endsWith('/locate')),
  ).toHaveLength(1);
  expect(
    get.mock.calls.filter(([path]) =>
      String(path).endsWith('/gov-actions-votes'),
    ),
  ).toHaveLength(0);
});
