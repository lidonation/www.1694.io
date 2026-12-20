import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { EkklesiaResults } from '@/components/budget/EkklesiaResultsCard';
import { BudgetBallotRows } from '@/components/votes/BudgetBallotRows';
import type { EkklesiaTally } from '@/lib/ekklesiaResults';
import axios from '@/services/axiosInstance';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/navigation', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
}));
const proposalId = 'c'.repeat(24);

function votes() {
  return renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ul>
        <BudgetBallotRows drepId="drep1test" />
      </ul>
    </QueryClientProvider>,
  );
}

test('an empty ballot history adds no rows, distinct from loading', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: [] });
  votes();
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument(),
  );
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
});

test('renders ballot links, an exact captured weight, and the vote separately from result state', async () => {
  const cycleHref =
    '/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026';
  vi.mocked(axios.get).mockResolvedValue({
    data: [
      {
        ballotId: 'ballot2026',
        title: 'Cardano Budget 2026',
        cycleHref,
        startsAt: null,
        endsAt: null,
        votingPower: '9007199254740993',
        proposals: [
          {
            id: proposalId,
            title: 'A budget proposal',
            votes: ['Abstain'],
            resultState: 'certified',
          },
        ],
      },
    ],
  });
  votes();
  expect(
    await screen.findByRole('link', { name: 'Cardano Budget 2026' }),
  ).toHaveAttribute('href', cycleHref);
  expect(screen.getByText('Off-chain · Ekklesia')).toBeInTheDocument();
  expect(screen.getByText('Voted on 1 proposal')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show 1 proposal vote' }));
  expect(screen.getByText('Abstain')).toBeInTheDocument();
  expect(screen.getByText('Certified')).toBeInTheDocument();
  expect(screen.getByText(/9,007,199,254,740,993/)).toBeInTheDocument();
});

const abstainOnly: EkklesiaTally = {
  proposalId,
  source: 'ekklesia',
  state: 'live',
  certifiedAt: null,
  historicalFinal: false,
  options: [
    { label: 'Yes', count: 0, votingPower: '0' },
    { label: 'No', count: 0, votingPower: '0' },
    { label: 'Abstain', count: 7, votingPower: '99123456789123456' },
  ],
  participation: {
    drepTotalVotes: 0,
    participatingAbstainers: {
      voterCount: { drep: 7 },
      totalVotingPower: { drep: '99123456789123456' },
    },
  },
  threshold: { percent: 67, comparison: 'gte', met: null },
};

test('all-Abstain fills only its bar and never marks the threshold as failed', async () => {
  const { container } = renderUi(<EkklesiaResults result={abstainOnly} />);
  expect(screen.getByText('Provisional')).toBeInTheDocument();
  expect(screen.getByText('Reported DRep abstainers: 7')).toBeInTheDocument();
  expect(screen.getByText(/Threshold not evaluated/)).toBeInTheDocument();
  expect(screen.queryByText('Threshold not met')).not.toBeInTheDocument();
  const abstain = screen.getByText('Abstain').closest('li')!;
  expect(abstain.querySelector('[aria-hidden="true"] > div')).toHaveStyle({
    width: '100%',
  });
  await expectNoAxeViolations(container);
});

test('shows the dated certification when the result is certified', () => {
  renderUi(
    <EkklesiaResults
      result={{
        ...abstainOnly,
        state: 'certified',
        historicalFinal: false,
        certifiedAt: '2026-06-19T15:47:55.674Z',
      }}
    />,
  );
  expect(
    screen.getByText(/Certified on/).querySelector('time'),
  ).toHaveAttribute('datetime', '2026-06-19T15:47:55.674Z');
});

test('draws the poll threshold line on the Yes share of Yes + No', () => {
  const { container } = renderUi(
    <EkklesiaResults
      result={{
        ...abstainOnly,
        options: [
          { label: 'Yes', count: 3, votingPower: '700' },
          { label: 'No', count: 1, votingPower: '300' },
          { label: 'Abstain', count: 7, votingPower: '5000' },
        ],
        threshold: { percent: 67, comparison: 'gte', met: true },
      }}
    />,
  );
  const share = container.querySelector('[data-poll-yes-share]')!;
  expect(share).toHaveTextContent('Yes share of Yes + No: 70%');
  expect(
    share.querySelector<HTMLElement>('[data-poll-threshold]')!.style
      .insetInlineStart,
  ).toContain('67%');
  expect(share.querySelector('.bg-status-success')).toHaveStyle({
    width: '70%',
  });
});
