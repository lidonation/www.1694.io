import { handles } from '../utils/visibleHandleMock';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { EkklesiaWhoVotedCard } from '@/components/governance/WhoVotedCard';
import type { BudgetBallotVoters } from '@/lib/ekklesiaResults';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const read = vi.hoisted(() => ({
  hook: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock('@/hooks/useBudgetBallotVoters', () => ({
  BUDGET_VOTERS_PAGE_SIZE: 10,
  useBudgetBallotVoters: read.hook,
}));
afterEach(() => vi.clearAllMocks());

const proposalId = '6a1512d73ea9a75799cf8f0b';
const alice = `drep1${'q'.repeat(53)}`;
const bob = `drep1${'z'.repeat(53)}`;
const page = (
  items: BudgetBallotVoters['items'],
  totalItems = items.length,
): BudgetBallotVoters => ({
  proposalId,
  resultState: 'certified',
  items,
  meta: {
    totalItems,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: Math.ceil(totalItems / 10),
  },
});
const loaded = (data: BudgetBallotVoters) =>
  read.hook.mockReturnValue({
    data,
    isError: false,
    isFetching: false,
    refetch: read.refetch,
  });

test('lists Ekklesia voters with profile links, power in ada and no body switch', async () => {
  loaded(
    page(
      [
        {
          drepId: alice,
          label: alice,
          name: 'Alice',
          votes: ['Abstain'],
          votingPower: '681707366937843',
        },
        {
          drepId: bob,
          label: bob,
          name: null,
          votes: ['Yes'],
          votingPower: '5000000',
        },
        {
          drepId: null,
          label: 'legacy-alias',
          name: null,
          votes: ['No'],
          votingPower: null,
        },
      ],
      23,
    ),
  );
  const { container } = renderUi(
    <EkklesiaWhoVotedCard proposalId={proposalId} />,
  );
  const card = screen.getByRole('region', { name: 'Who voted' });
  const table = within(card).getByRole('table');
  expect(within(card).getByText('Off-chain · Ekklesia')).toBeInTheDocument();
  expect(
    within(card).getByText(/23 DReps voted in Ekklesia/),
  ).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'Alice' })).toHaveAttribute(
    'href',
    expect.stringContaining(`/dreps/${alice}`),
  );
  expect(within(card).queryByRole('tablist')).not.toBeInTheDocument();
  expect(within(card).queryByRole('radiogroup')).not.toBeInTheDocument();
  expect(
    within(card).queryByRole('columnheader', { name: 'Voted' }),
  ).not.toBeInTheDocument();
  // The undecoded alias is shown, never linked or looked up for a handle.
  expect(within(table).getByText('legacy-alias')).toBeInTheDocument();
  expect(
    within(card).queryByRole('link', { name: 'legacy-alias' }),
  ).not.toBeInTheDocument();
  expect(handles.lookup).not.toHaveBeenCalledWith(
    'legacy-alias',
    expect.anything(),
  );
  expect(
    within(card)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href')),
  ).not.toContain(expect.stringContaining('legacy-alias'));
  expect(
    within(table).getByRole('img', { name: /681,707,366/ }),
  ).toBeInTheDocument();
  expect(
    within(card).getByRole('navigation', { name: 'Voter pages' }),
  ).toBeInTheDocument();
  expect(read.hook).toHaveBeenLastCalledWith(proposalId, 1);
  fireEvent.click(within(card).getByRole('button', { name: /2/ }));
  expect(read.hook).toHaveBeenLastCalledWith(proposalId, 2);
  await expectNoAxeViolations(container);
});

test('shows the empty state when Ekklesia recorded no DRep vote', () => {
  loaded(page([]));
  renderUi(<EkklesiaWhoVotedCard proposalId={proposalId} />);
  expect(
    screen.getByText('No DRep votes were recorded in Ekklesia.'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('offers a retry when the voter read fails', () => {
  read.hook.mockReturnValue({
    data: undefined,
    isError: true,
    isFetching: false,
    refetch: read.refetch,
  });
  renderUi(<EkklesiaWhoVotedCard proposalId={proposalId} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(read.refetch).toHaveBeenCalled();
});
