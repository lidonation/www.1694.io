import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { VotesTab } from '@/components/votes/VotesTab';
import SubmitCard from '@/components/atoms/DrepGovActionSubmitCard';
import axiosInstance from '@/services/axiosInstance';
import { renderUi } from './ui/helpers';

const m = vi.hoisted(() => ({ votes: vi.fn(), proposals: vi.fn() }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ drepid: 'drep1abc' }),
  usePathname: () => '/en/dreps/drep1abc/votes',
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/hooks/useGetDRepGovActionsVotesQuery', () => ({
  useGetDRepGovActionsVotesQuery: m.votes,
}));
vi.mock('@/hooks/useGetProposalByHashQuery', () => ({
  useGetProposalsQuery: m.proposals,
}));
vi.mock('@/hooks/useEpochParamsQuery', () => ({
  useEpochParamsQuery: () => ({
    epochParams: { dvt_treasury_withdrawal: '0.99' },
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ latestEpoch: 600 }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(axiosInstance.get);
const hash = 'ab'.repeat(32);
const tally = {
  votingBodies: ['drep'],
  tallyState: 'open',
  bootstrapPhase: false,
  tallies: [
    { body: 'drep', yesPercentage: 58.4, noPercentage: 41.6, threshold: 66.67 },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
});
const show = (ui: React.ReactElement) =>
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );

test('Votes puts API rows in the full card before rationale, muting the did-not-vote row', () => {
  m.votes.mockReturnValue({
    govActions: {
      data: [
        {
          ...tally,
          gov_action_proposal_id: hash,
          proposal_tx_hash: hash,
          proposal_id: hash,
          gov_action_proposal_index: 0,
          vote: 'Did not vote',
          type: 'treasury_withdrawals',
          status: 'voting_open',
          proposal: { title: 'Fund a public good' },
        },
      ],
      totalPages: 1,
      currentPage: 1,
      totalItems: 1,
    },
  });
  const { container } = show(
    <VotesTab
      drepId="drep1abc"
      opening={{ request: 'page=1', rationales: {} }}
    />,
  );
  const card = screen.getByRole('article', { name: 'Fund a public good' });
  expect(card).toHaveTextContent('58.4% Yes · 41.6% No · threshold 66.67%');
  expect(card).toHaveAttribute('data-muted', 'true');
  expect(container.querySelector('[data-tally-segment="no"]')).toHaveClass(
    'border',
  );
  const text = card.textContent!;
  expect(text.indexOf('Tally so far')).toBeLessThan(
    text.indexOf('This DRep has not voted'),
  );
});

test('Votes takes the info-action state from the card reference type', () => {
  m.votes.mockReturnValue({
    govActions: {
      data: [
        {
          ...tally,
          gov_action_proposal_id: hash,
          proposal_tx_hash: hash,
          proposal_id: hash,
          gov_action_proposal_index: 0,
          vote: 'Yes',
          status: 'voting_open',
          proposal: { title: 'Ask the community', type: 'InfoAction' },
        },
      ],
      totalPages: 1,
      currentPage: 1,
      totalItems: 1,
    },
  });
  show(
    <VotesTab
      drepId="drep1abc"
      opening={{ request: 'page=1', rationales: {} }}
    />,
  );
  expect(
    screen.getByRole('article', { name: 'Ask the community' }),
  ).toHaveTextContent('58.4% Yes · 41.6% No · no threshold for info actions');
});

test('submission card reads the canonical detail tally, never the current parameter threshold', async () => {
  m.proposals.mockReturnValue({
    Proposals: [
      {
        id: 'action#3',
        txHash: hash,
        governanceType: 'TreasuryWithdrawals',
        expirationEpoch: 610,
      },
    ],
    isProposalsLoading: false,
  });
  get.mockResolvedValue({ data: tally });
  show(<SubmitCard hash={hash} />);
  expect(
    await screen.findByText('58.4% Yes · 41.6% No · threshold 66.67%'),
  ).toBeInTheDocument();
  expect(get).toHaveBeenCalledWith('proposals/action%233');
  expect(screen.queryByText(/99%/)).toBeNull();
});

test('detail failure does not synthesize rows from current parameters or cached cast counts', async () => {
  m.proposals.mockReturnValue({
    Proposals: [
      { id: 'action#3', txHash: hash, governanceType: 'TreasuryWithdrawals' },
    ],
    isProposalsLoading: false,
  });
  get.mockRejectedValue(new Error('offline'));
  show(<SubmitCard hash={hash} />);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('group', { name: 'Tally so far' })).toBeNull();
  expect(screen.queryByText(/99%/)).toBeNull();
});
