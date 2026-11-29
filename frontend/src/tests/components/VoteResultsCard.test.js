import { renderUi } from './ui/helpers';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import VoteResultsCard from '@/components/proposals/VoteResultsCard';

const votes = vi.hoisted(() => ({ data: undefined }));
vi.mock('@/hooks/usePollVotes', () => ({
  usePollVotes: () => ({ data: votes.data, isLoading: false }),
}));
beforeEach(() => {
  votes.data = undefined;
});

describe('VoteResultsCard honest empty state (issue 227)', () => {
  test('renders no NaN/Invalid Date/undefined when poll missing', () => {
    const { container } = render(
      <VoteResultsCard poll={undefined} showFullDetails={false} />,
    );
    const text = container.textContent || '';
    expect(text).not.toMatch(/NaN/);
    expect(text).not.toMatch(/Invalid Date/);
    expect(text).not.toMatch(/undefined/);
    expect(screen.getByText(/Vote counts unavailable/i)).toBeInTheDocument();
  });

  test('renders Unknown power instead of NaN when vote powers missing', () => {
    const poll = [{ id: '1', attributes: { poll_yes: 3, poll_no: 2 } }];
    const { container } = render(
      <VoteResultsCard poll={poll} showFullDetails={false} />,
    );
    const text = container.textContent || '';
    expect(text).not.toMatch(/NaN/);
  });

  test('treats null vote counts as unavailable, not zero', () => {
    const poll = [{ id: '1', attributes: { poll_yes: null, poll_no: null } }];
    render(<VoteResultsCard poll={poll} showFullDetails={false} />);
    expect(screen.getByText(/Vote counts unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/0 total vote/i)).not.toBeInTheDocument();
  });
});

test('renders ada powers once with exact precision, not duplicate currency signs', () => {
  votes.data = {
    totalYesPower: '45000000000123456',
    totalNoPower: '1000000',
    totalVotingPower: '45000000001123456',
    votes: [],
  };
  const { container } = renderUi(
    <VoteResultsCard
      poll={[{ id: '1', attributes: { poll_yes: 1, poll_no: 1 } }]}
      showFullDetails={false}
    />,
  );
  expect(container.textContent).not.toMatch(/₳\s*₳/);
  expect(
    screen.getByRole('img', { name: '₳\u00a045,000,000,000.123456' }),
  ).toBeInTheDocument();
});
