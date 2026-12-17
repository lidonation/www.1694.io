import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { EkklesiaResults } from '@/components/budget/EkklesiaResultsCard';
import { BudgetBallotVotes } from '@/components/votes/BudgetBallotVotes';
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
      <BudgetBallotVotes drepId="drep1test" />
    </QueryClientProvider>,
  );
}

test('an empty ballot history is distinct from loading or an error', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: [] });
  votes();
  const section = screen.getByRole('region', {
    name: 'Intersect budget ballots',
  });
  expect(within(section).getByText('Off-chain · Ekklesia')).toBeInTheDocument();
  expect(
    await within(section).findByText(
      /no recorded Intersect budget-ballot votes/,
    ),
  ).toBeInTheDocument();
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
