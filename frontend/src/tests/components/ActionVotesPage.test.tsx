import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ActionVotesPage } from '@/components/governance/ActionVotesPage';
import { parseActionVotesParams } from '@/lib/governanceActionParams';
import type { GovernanceActionVotesPage } from '@/services/requests/governanceActions.contract';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => nav,
  usePathname: () => '/en/cardano-governance-actions/action/votes',
}));
afterEach(() => vi.clearAllMocks());
const counts = { yes: 12, no: 2, abstain: 1, didNotVote: 0 };
const data: GovernanceActionVotesPage = {
  id: 'action',
  canonicalId: 'action',
  items: [
    {
      voterId: 'drep1alice',
      name: 'Alice',
      ticker: null,
      isScript: true,
      vote: 'yes',
      votingPowerLovelace: '10000000',
      powerEpoch: 643,
      powerSource: 'stored_vote',
      epoch: 644,
      date: '2026-11-25T00:00:00Z',
      txHash: null,
      rationale: { url: 'https://example.com/vote.json', hash: null },
      replacedVote: { vote: 'no', epoch: 643 },
    },
  ],
  meta: { totalItems: 15, currentPage: 1, itemsPerPage: 10, totalPages: 2 },
  counts: {
    dreps: counts,
    pools: counts,
    committee: { ...counts, didNotVote: 1 },
  },
  committeeState: 'available',
};
const view = (overrides: Partial<Parameters<typeof ActionVotesPage>[0]> = {}) =>
  renderUi(
    <>
      <h1>Who voted</h1>
      <ActionVotesPage
        actionId="action"
        bodies={['dreps', 'pools', 'committee']}
        state={parseActionVotesParams({}).state}
        result={{ kind: 'ok', data }}
        {...overrides}
      />
    </>,
  );

test('full DRep rows have five columns, script, changed vote, date, and an action-focused rationale link', () => {
  view();
  const table = within(screen.getByRole('table'));
  expect(table.getAllByRole('columnheader')).toHaveLength(5);
  expect(table.getByText('Changed from No in epoch 643')).toBeInTheDocument();
  expect(table.getByText('script')).toBeInTheDocument();
  expect(table.getByRole('link', { name: 'Read rationale' })).toHaveAttribute(
    'href',
    '/en/dreps/drep1alice/votes?action=action',
  );
  expect(table.getByText('Epoch 644')).toBeInTheDocument();
  expect(table.getByText('November 25, 2026')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /next/i })).toHaveAttribute(
    'href',
    expect.stringContaining('page=2'),
  );
});
test('committee rows omit voting power; absent rationale has accessible text', () => {
  view({
    state: parseActionVotesParams({ body: 'committee' }).state,
    result: {
      kind: 'ok',
      data: {
        ...data,
        items: [{ ...data.items[0], vote: null, rationale: null }],
      },
    },
  });
  const table = within(screen.getByRole('table'));
  expect(table.getAllByRole('columnheader')).toHaveLength(4);
  expect(table.queryByText('Voting power')).not.toBeInTheDocument();
  expect(table.getByText('Did not vote')).toBeInTheDocument();
  expect(table.getByLabelText('no rationale')).toBeInTheDocument();
});
test('pool rationale is an external anchor, not a DRep profile', () => {
  view({ state: parseActionVotesParams({ body: 'pools' }).state });
  const a = within(screen.getByRole('table')).getByRole('link', {
    name: 'Rationale ↗',
  });
  expect(a).toHaveAttribute('href', 'https://example.com/vote.json');
  expect(a).toHaveAttribute('target', '_blank');
  expect(a).toHaveAttribute('rel', 'noopener noreferrer');
});
test('body navigation retains vote but resets page; subsequent controls preserve pending state', () => {
  view({ state: parseActionVotesParams({ vote: 'yes', page: '2' }).state });
  act(() => screen.getByRole('tab', { name: 'Stake pools (15)' }).click());
  expect(nav.push).toHaveBeenLastCalledWith(
    expect.stringContaining('?body=pools&vote=yes'),
    { scroll: false },
  );
  expect(nav.push.mock.calls.at(-1)?.[0]).not.toContain('page=');
});
for (const state of ['empty', 'no-match', 'failed', 'loading'] as const)
  test(`${state} state is accessible in both themes`, async () => {
    const empty = {
      ...data,
      items: [],
      meta: { ...data.meta, totalItems: 0, totalPages: 0 },
      counts: {
        dreps: { ...counts, yes: 0, no: 0, abstain: 0 },
        pools: { ...counts, yes: 0, no: 0, abstain: 0 },
        committee: { ...counts, yes: 0, no: 0, abstain: 0 },
      },
    };
    let stateData = data;
    if (state === 'empty') stateData = empty;
    if (state === 'no-match') stateData = { ...data, items: [] };
    const result =
      state === 'failed'
        ? { kind: 'unavailable' as const }
        : { kind: 'ok' as const, data: stateData };
    const { container } = view({
      result,
      loading: state === 'loading',
      state: parseActionVotesParams(state === 'no-match' ? { q: 'nobody' } : {})
        .state,
    });
    const label = {
      empty: 'No votes have been cast yet',
      'no-match': 'No votes match',
      failed: 'We could not load the votes',
      loading: 'Loading votes…',
    }[state];
    expect(screen.getByText(label)).toBeInTheDocument();
    if (state === 'empty')
      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      await expectNoAxeViolations(container);
    }
  });

test('successful page and stale head are accessible; source disappears on failed reads', async () => {
  const { container, unmount } = view({ stale: true });
  expect(container.querySelector('[data-action-stale]')).toBeInTheDocument();
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme;
    await expectNoAxeViolations(container);
  }
  unmount();
  view({ stale: true, result: { kind: 'unavailable' } });
  expect(document.querySelector('[data-action-stale]')).not.toBeInTheDocument();
  act(() => screen.getByRole('button', { name: 'Try again' }).click());
  expect(nav.refresh).toHaveBeenCalledOnce();
});
test('unsafe rationale anchors are never navigable', () => {
  view({
    result: {
      kind: 'ok',
      data: {
        ...data,
        items: [
          {
            ...data.items[0],
            rationale: { url: 'javascript:alert(1)', hash: null },
          },
        ],
      },
    },
  });
  expect(
    within(screen.getByRole('table')).getByLabelText('no rationale'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Read rationale' }),
  ).not.toBeInTheDocument();
});
test('a one-page search shows its query and no pager', () => {
  view({
    state: parseActionVotesParams({ q: 'alice' }).state,
    result: {
      kind: 'ok',
      data: {
        ...data,
        meta: {
          totalItems: 1,
          currentPage: 1,
          itemsPerPage: 10,
          totalPages: 1,
        },
      },
    },
  });
  expect(screen.getByText('1 result for “alice”')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /next/i })).not.toBeInTheDocument();
});

test('UI SDK agents discover and change the named page controls', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  const agent = createAgent();
  view();
  const labels = agent
    .snapshot()
    .filter((entry) => !entry.offPage)
    .map((entry) => entry.label);
  expect(labels).toContain('Search by name or ID');
  expect(labels).toContain('Vote');
  expect(labels).toContain('Sort by');
  await act(async () => {
    await agent.act({
      steps: [{ ref: 'Vote', action: 'setValue', args: ['yes'] }],
    });
  });
  expect(nav.push).toHaveBeenLastCalledWith(
    expect.stringContaining('vote=yes'),
    { scroll: false },
  );
  await act(async () => {
    await agent.act({
      steps: [{ ref: 'Sort by', action: 'setValue', args: ['newest'] }],
    });
  });
  expect(nav.push).toHaveBeenLastCalledWith(
    expect.stringContaining('?vote=yes&sort=newest'),
    { scroll: false },
  );
});

test('surrounding search whitespace never navigates, resets paging or erases the draft', async () => {
  vi.useFakeTimers();
  try {
    view({ state: parseActionVotesParams({ q: 'Alice' }).state });
    const input = screen.getByRole('searchbox', {
      name: 'Search by name or ID',
    });
    fireEvent.input(input, { target: { value: 'Alice ' } });
    act(() => vi.advanceTimersByTime(400));
    expect(nav.push).not.toHaveBeenCalled();
    expect(input).toHaveValue('Alice ');
    act(() => screen.getByRole('link', { name: /next/i }).click());
    expect(nav.push).toHaveBeenLastCalledWith(
      expect.stringContaining('?q=Alice&page=2'),
      { scroll: false },
    );
  } finally {
    vi.useRealTimers();
  }
});

test('a pasted control character searches as a space instead of erasing the draft', async () => {
  vi.useFakeTimers();
  try {
    view();
    const input = screen.getByRole('searchbox', {
      name: 'Search by name or ID',
    });
    fireEvent.input(input, { target: { value: 'Ali\tce' } });
    act(() => vi.advanceTimersByTime(400));
    expect(nav.push).toHaveBeenLastCalledWith(
      expect.stringContaining('?q=Ali+ce'),
      { scroll: false },
    );
    expect(input).toHaveValue('Ali\tce');
  } finally {
    vi.useRealTimers();
  }
});
