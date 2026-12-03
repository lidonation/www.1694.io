import { renderUi } from '../components/ui/helpers';
import { afterEach, describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProposalDetailPage from '@/app/[locale]/cardano-governance-proposals/[id]/page';
import { useGetActionProposalQuery } from '@/hooks/useGetActionProposalQuery';
import { useGetActionProposalPollQuery } from '@/hooks/useGetActionProposalPollQuery';

const route = vi.hoisted(() => ({ id: '20' }));
afterEach(() => {
  route.id = '20';
});
vi.mock('next/navigation', async (original) => ({
  ...(await original()),
  useParams: () => ({ id: route.id, locale: 'en' }),
  usePathname: () => '/en/cardano-governance-proposals/record',
}));

vi.mock('@/hooks/useGetActionProposalQuery', () => ({
  useGetActionProposalQuery: vi.fn(),
}));

vi.mock('@/hooks/useGetActionProposalPollQuery', () => ({
  useGetActionProposalPollQuery: vi.fn(),
}));

vi.mock('@/hooks/useUserCatalystParticipationQuery', () => ({
  useUserParticipationQuery: () => ({ data: undefined, isLoading: false }),
}));

vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: false, isDRep: false },
  }),
}));

vi.mock('@/components/molecules/BreadCrumbs', () => ({
  __esModule: true,
  default: ({ crumbs }) => (
    <div data-testid="breadcrumbs">
      {crumbs.map((crumb) => crumb.label).join(' / ')}
    </div>
  ),
}));

vi.mock('@/components/proposals/ProposalIdentity', () => ({
  __esModule: true,
  default: () => <div data-testid="proposal-identity" />,
}));

vi.mock('@/components/proposals/ProposalDetails', () => ({
  __esModule: true,
  default: () => <div data-testid="proposal-details" />,
}));

vi.mock('@/components/proposals/ProposalComments', () => ({
  __esModule: true,
  default: () => <div data-testid="proposal-comments" />,
}));

vi.mock('@/components/proposals/VoteResultsCard', () => ({
  __esModule: true,
  default: () => <div data-testid="vote-results-card" />,
}));

vi.mock('@/components/proposals/VotingSection', () => ({
  __esModule: true,
  default: () => <div data-testid="voting-section" />,
}));

vi.mock('@/components/proposals/CatalystParticipation', () => ({
  __esModule: true,
  default: () => <div data-testid="catalyst-participation" />,
}));

describe('proposal detail error states', () => {
  test('does not render proposal content when proposal request fails', () => {
    useGetActionProposalQuery.mockReturnValue({
      actionProposal: undefined,
      isActionProposalLoading: false,
      isActionProposalError: true,
    });
    useGetActionProposalPollQuery.mockReturnValue({
      poll: undefined,
      isPollLoading: false,
      isPollError: true,
    });

    render(<ProposalDetailPage />);
    expect(useGetActionProposalQuery).toHaveBeenCalledWith(20);
    expect(useGetActionProposalPollQuery).toHaveBeenCalledWith(20);

    expect(
      screen.getByText(/Proposal details are currently unavailable/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId('breadcrumbs')).toHaveTextContent(
      'Proposal unavailable',
    );
    expect(screen.queryByTestId('proposal-identity')).not.toBeInTheDocument();
    expect(screen.queryByTestId('proposal-details')).not.toBeInTheDocument();
    expect(screen.queryByTestId('proposal-comments')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('catalyst-participation'),
    ).not.toBeInTheDocument();
  });

  test('keeps proposal content when only poll request fails', () => {
    useGetActionProposalQuery.mockReturnValue({
      actionProposal: {
        data: {
          attributes: {
            bd_proposal_detail: {
              data: { attributes: { proposal_name: 'Proposal 20' } },
            },
          },
        },
      },
      isActionProposalLoading: false,
      isActionProposalError: false,
    });
    useGetActionProposalPollQuery.mockReturnValue({
      poll: undefined,
      isPollLoading: false,
      isPollError: true,
    });

    render(<ProposalDetailPage />);
    expect(useGetActionProposalQuery).toHaveBeenCalledWith(20);
    expect(useGetActionProposalPollQuery).toHaveBeenCalledWith(20);

    expect(
      screen.getByText(/Poll results are currently unavailable/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId('proposal-identity')).toBeInTheDocument();
    expect(screen.getByTestId('proposal-details')).toBeInTheDocument();
    expect(screen.getByTestId('proposal-comments')).toBeInTheDocument();
    expect(screen.queryByTestId('voting-section')).not.toBeInTheDocument();
  });
});

test('source-backed chain route preserves its ID and does not request a numeric poll', () => {
  route.id = 'a'.repeat(64) + '#0';
  const missing = { availability: 'not imported', reason: 'No fixture amount' };
  useGetActionProposalQuery.mockReturnValue({
    actionProposal: {
      record: {
        title: 'Source title',
        group: { slug: 'intersect', name: 'Intersect' },
        cycle: { slug: 'round-1', label: 'Round 1' },
        requested: missing,
        awarded: missing,
        paid: missing,
      },
    },
    isActionProposalLoading: false,
    isActionProposalError: false,
  });
  useGetActionProposalPollQuery.mockReturnValue({});
  renderUi(<ProposalDetailPage />);
  expect(useGetActionProposalQuery).toHaveBeenLastCalledWith(route.id);
  expect(useGetActionProposalPollQuery).toHaveBeenLastCalledWith(undefined);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Source title',
  );
});
