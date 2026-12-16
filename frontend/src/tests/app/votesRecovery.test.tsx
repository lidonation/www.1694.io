import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { VotesComposition, VotesTab } from '@/components/votes/VotesTab';
import type { VotesCompositionProps } from '@/components/votes/VotesTab';
import messages from '../../../messages/en.json';
import { votesPage } from '../fixtures/votes';
import axiosInstance from '@/services/axiosInstance';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const nav = vi.hoisted(() => ({ push: vi.fn(), search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/de/dreps/id/votes',
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
function show(props: Partial<VotesCompositionProps> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const content = (props: Partial<VotesCompositionProps>) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <VotesComposition
          state={{ page: 1, filters: {} }}
          busy={false}
          error={false}
          retry={vi.fn()}
          {...props}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(content(props));
  return {
    ...view,
    update: (next: Partial<VotesCompositionProps>) =>
      view.rerender(content(next)),
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  nav.search = '';
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { body: { comment: 'Healthy rationale' } },
  });
});
test('a direct vote link locates the action for the script credential', async () => {
  const id = 'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx';
  const lookup =
    'drep_script1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknj5wf0ec';
  const actionId = 'gov_action1target';
  nav.search = `action=${actionId}`;
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: {
      actionId,
      found: false,
      currentPage: null,
      itemsPerPage: 5,
      page: null,
    },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <VotesTab
          drepId={id}
          opening={{ request: nav.search, rationales: {} }}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  try {
    await waitFor(() =>
      expect(axiosInstance.get).toHaveBeenCalledWith(
        `/dreps/${lookup}/gov-actions-votes/locate`,
        { params: { actionId }, signal: expect.anything() },
      ),
    );
  } finally {
    view.unmount();
    client.clear();
  }
});

test('first load has summary and five card skeletons, one polite region and usable filters', () => {
  const { container } = show({ busy: true });
  expect(container.querySelectorAll('[data-votes-skeleton]')).toHaveLength(5);
  expect(container.querySelector('[data-record-loading]')).toBeTruthy();
  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(screen.getByRole('combobox', { name: 'Vote' })).not.toBeDisabled();
  expect(screen.queryByText(/Voting record unavailable/)).toBeNull();
});
test('filtered empty preserves totals and clear resets selection and focuses Vote', () => {
  show({
    state: { page: 1, filters: { vote: 'yes', status: 'expired' } },
    data: { ...votesPage(), data: [], totalItems: 0, totalPages: 0 },
  });
  expect(
    screen.getByRole('heading', { name: 'No actions match these filters' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('41 votes on 46 closed governance actions'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(nav.push).toHaveBeenCalledWith('/de/dreps/id/votes?page=1', {
    scroll: false,
  });
  expect(screen.getByRole('combobox', { name: 'Vote' })).toHaveFocus();
});
test('unfiltered eligible empty is not a failed request', () => {
  show({ data: { ...votesPage(), data: [], totalItems: 0, totalPages: 0 } });
  expect(
    screen.getByRole('heading', { name: 'No eligible governance actions' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
  expect(screen.queryByText(/Change the filters/)).toBeNull();
});
test('retained stale data and exact provenance survive failed refresh, duplicate retry disabled', () => {
  const data = {
    ...votesPage(),
    updatedAt: '2020-01-01T00:00:00Z',
    epoch: 598,
    chainEpoch: 600,
  };
  show({ data, error: true, busy: true });
  expect(screen.getAllByRole('article')).toHaveLength(5);
  expect(screen.getByText('Checking for updates…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  expect(
    screen.queryByRole('heading', {
      name: 'Could not load governance actions',
    }),
  ).toBeNull();
  expect(screen.getByText('Checking for updates…')).not.toHaveAttribute('role');
});
test('reference failure is one warning, not lost chain-backed rows', () => {
  const data = votesPage();
  data.data.forEach((r) => {
    r.proposal.title = null;
  });
  show({ data });
  expect(
    screen.getAllByText('Some action references are unavailable'),
  ).toHaveLength(1);
  expect(screen.getAllByRole('article')).toHaveLength(5);
});
test('past-end recovery preserves valid filters', () => {
  show({
    state: { page: 99, filters: { vote: 'yes' } },
    data: { ...votesPage(), data: [] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Go to the first page' }));
  expect(nav.push).toHaveBeenCalledWith('/de/dreps/id/votes?vote=yes&page=1', {
    scroll: false,
  });
});

test('unavailable reference/tally/summary and unknown absence coexist without erasing chain rows', () => {
  const data = votesPage();
  data.totals = null;
  data.totalsReason = 'registration_unavailable';
  for (const row of data.data) {
    row.proposal.title = null;
    row.vote = 'Did not vote';
    row.status = 'unknown';
    row.tallies.forEach((t) => {
      t.yesPercentage = null;
      t.noPercentage = null;
    });
  }
  const { container } = show({ data });
  expect(screen.getAllByRole('article')).toHaveLength(5);
  expect(screen.getByText('Voting record unavailable')).toBeInTheDocument();
  expect(screen.getAllByText('No vote recorded')).toHaveLength(5);
  expect(screen.getAllByText('Status unknown')).toHaveLength(5);
  expect(screen.getAllByText(/voting may be open or closed/)).toHaveLength(5);
  expect(screen.getAllByText(/Tally unavailable/)).toHaveLength(5);
  expect(container.querySelector('[data-record-bar]')).toBeNull();
  expect(container.querySelector('[data-votes-results] time')).toBeNull();
  expect(screen.queryByText('Rationale')).toBeNull();
});

test('rationale loading stays local while the list and invariant summary remain usable', () => {
  vi.mocked(axiosInstance.get).mockImplementation(() => new Promise(() => {}));
  show({ data: votesPage() });
  expect(screen.getAllByText('Loading the rationale')).toHaveLength(2);
  expect(screen.getAllByRole('article')).toHaveLength(5);
  expect(
    screen.getByText('41 votes on 46 closed governance actions'),
  ).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Vote' })).not.toBeDisabled();
});

test('local tally retry uses canonical proposal detail, retains all cards and never reloads the record', async () => {
  const data = votesPage();
  for (const row of data.data)
    row.tallies.forEach((t) => {
      t.yesPercentage = null;
      t.noPercentage = null;
    });
  vi.mocked(axiosInstance.get).mockImplementation(async (path) => ({
    data: String(path).startsWith('proposals/')
      ? votesPage().data[0]
      : { body: { comment: 'Healthy rationale' } },
  }));
  const view = show({ data, state: { page: 2, filters: { vote: 'yes' } } });
  const button = screen.getAllByRole('button', { name: 'Try tally again' })[0];
  button.focus();
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText(/60.0% Yes/);
  expect(
    vi
      .mocked(axiosInstance.get)
      .mock.calls.filter(([path]) => String(path).startsWith('proposals/')),
  ).toHaveLength(1);
  expect(screen.getAllByRole('article')).toHaveLength(5);
  expect(nav.push).not.toHaveBeenCalled();
  view.update({
    data: structuredClone(data),
    state: { page: 2, filters: { vote: 'yes' } },
  });
  expect(
    screen.getAllByRole('button', { name: 'Try tally again' }),
  ).toHaveLength(5);
  expect(
    screen.getByText('41 votes on 46 closed governance actions'),
  ).toBeInTheDocument();
});

test('labels an empty unverified record as an indexed result, not an outage', () => {
  const data = {
    ...votesPage(),
    history: 'unverified' as const,
    data: [],
    totalItems: 0,
    totalPages: 0,
  };
  show({ data });
  expect(screen.getByRole('status')).toHaveTextContent(
    'History coverage is unverified',
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'No eligible actions in the index',
  );
  expect(
    screen.getByText(/Totals and missed votes reflect indexed data only/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', {
      name: 'Could not load governance actions',
    }),
  ).not.toBeInTheDocument();
});

test('an unverified locate miss is scoped to the index', () => {
  show({ target: 'action', absent: true, indexedMiss: true });
  expect(
    screen.getByText(
      'This action was not found in the indexed voting record. History coverage is unverified.',
    ),
  ).toBeInTheDocument();
});
