import { renderUi } from './ui/helpers';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import VoteResultsCard from '@/components/proposals/VoteResultsCard';
const result = vi.hoisted(() => ({
  data: undefined,
  isLoading: false,
  isError: false,
}));
vi.mock('@/hooks/useProposalPollTally', () => ({
  useProposalPollTally: () => result,
}));
beforeEach(() => {
  result.data = undefined;
  result.isLoading = false;
  result.isError = false;
});
const poll = [
  { id: '2', attributes: { bd_proposal_id: '1', poll_yes: 999, poll_no: 999 } },
];
describe('server poll tally', () => {
  test('does not present legacy poll counters as the server result', () => {
    renderUi(<VoteResultsCard poll={poll} />);
    expect(
      screen.getByText('Poll results are unavailable.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/999/)).not.toBeInTheDocument();
  });
  test('renders exact server counts, powers, shares and unknown count', () => {
    result.data = {
      state: 'live',
      yes: {
        count: 1001,
        powerAda: '12.500001',
        sharePercent: '62.5000',
        unknownPowerCount: 4,
      },
      no: {
        count: 2,
        powerAda: '7.500001',
        sharePercent: '37.5000',
        unknownPowerCount: 1,
      },
    };
    renderUi(<VoteResultsCard poll={poll} />);
    expect(screen.getByText(/^1001 -/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /12\.500001/ })).toBeInTheDocument();
    expect(screen.getByText(/62\.5000%/)).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(
      screen.getByText('Shares use known voting power only.'),
    ).toBeInTheDocument();
  });
  test('does not show power or shares for a pending snapshot', () => {
    result.data = {
      state: 'pending',
      yes: {
        count: 3,
        powerAda: null,
        sharePercent: null,
        unknownPowerCount: 3,
      },
      no: {
        count: 1,
        powerAda: null,
        sharePercent: null,
        unknownPowerCount: 1,
      },
    };
    renderUi(<VoteResultsCard poll={poll} />);
    expect(screen.getByText('Result pending.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^₳/)).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
  test('has no legacy client-side tally imports anywhere in proposal components', async () => {
    const files = import.meta.glob('/src/components/proposals/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
    });
    for (const load of Object.values(files)) {
      expect(await load()).not.toMatch(
        /(?:from\s+|import\s*\()['"][^'"]*(?:usePollVotes|getBudgetDiscussionPollVotes|getDRepVotingPowerList)/,
      );
    }
  });
});
