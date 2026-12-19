import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { VotesTab } from '@/components/votes/VotesTab';
import messages from '../../../messages/en.json';
import { VOTES_DREP, votesPage } from '../fixtures/votes';
import { votesRequest, readVotesState } from '@/lib/drepVotes';

const nav = vi.hoisted(() => ({ params: '', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.params),
  usePathname: () => '/en/dreps/id/votes',
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const ballots = vi.hoisted(() => ({ enabled: [] as boolean[] }));
vi.mock('@/hooks/useDrepBudgetBallots', () => ({
  useDrepBudgetBallots: (_id: string, enabled = true) => {
    ballots.enabled.push(enabled);
    return {
      data: [
        {
          ballotId: 'ballot2025',
          title: '2025 Cardano Budget',
          cycleHref:
            '/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
          startsAt: null,
          endsAt: null,
          votingPower: null,
          proposals: [
            {
              id: 'c'.repeat(24),
              title: 'A budget proposal',
              votes: ['Yes'],
              resultState: 'historical-final',
            },
          ],
        },
      ],
    };
  },
}));

function show() {
  const opening = {
    request: votesRequest(readVotesState(new URLSearchParams(nav.params))),
    page: votesPage(1),
    rationales: {},
  };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <VotesTab drepId={VOTES_DREP} opening={opening} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  const list = screen
    .getAllByRole('list')
    .find((element) => element.tagName === 'OL')!;
  return {
    list,
    offChainRows: () =>
      list.querySelectorAll(':scope > li[data-votes-offchain]'),
  };
}

beforeEach(() => {
  nav.params = 'page=1';
  ballots.enabled = [];
  vi.clearAllMocks();
});

test('Ekklesia ballots are off-chain rows inside the main Votes list, not a separate block', () => {
  const { list, offChainRows } = show();
  expect(offChainRows()).toHaveLength(1);
  const row = offChainRows()[0] as HTMLElement;
  expect(within(row).getByText('Off-chain · Ekklesia')).toBeInTheDocument();
  expect(
    within(row).getByRole('link', { name: '2025 Cardano Budget' }),
  ).toBeInTheDocument();
  // On-chain rows stay in the same list.
  expect(list.querySelectorAll(':scope > li').length).toBeGreaterThan(1);
  expect(
    screen.queryByRole('region', { name: 'Intersect budget ballots' }),
  ).not.toBeInTheDocument();
});

test('the Source filter writes the URL and resets the page', async () => {
  nav.params = 'page=2';
  show();
  const select = screen.getByRole('combobox', { name: 'Source' });
  fireEvent.keyDown(select, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'On-chain' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/id/votes?source=onchain&page=1',
    { scroll: false },
  );
});

test('On-chain hides the ballots and does not read them', () => {
  nav.params = 'source=onchain&page=1';
  const { list, offChainRows } = show();
  expect(offChainRows()).toHaveLength(0);
  expect(list.querySelectorAll(':scope > li').length).toBeGreaterThan(0);
  expect(ballots.enabled.every((enabled) => !enabled)).toBe(true);
});

test('Off-chain shows only the ballots, with their count and no pagination', () => {
  nav.params = 'source=offchain&page=1';
  const { list, offChainRows } = show();
  expect(offChainRows()).toHaveLength(1);
  expect(list.querySelectorAll(':scope > li')).toHaveLength(1);
  expect(screen.getByText('1 off-chain ballot')).toBeInTheDocument();
  expect(
    screen.queryByRole('navigation', { name: /pagination/i }),
  ).not.toBeInTheDocument();
});

test('a chain-only filter leaves the ballots out', () => {
  nav.params = 'actionType=info_action&page=1';
  expect(show().offChainRows()).toHaveLength(0);
});

test('Off-chain still shows the ballots on a stale page number', () => {
  nav.params = 'source=offchain&page=3';
  expect(show().offChainRows()).toHaveLength(1);
});
