import type { DRepGovActionVote } from '../../types/drep-votes';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
vi.mock('@/hooks/useGetVoteRationale', () => ({
  useGetVoteRationale: vi.fn(() => ({})),
}));
vi.mock('@/hooks/useGetProposalMetadataByHash', () => ({
  useGetProposalMetadataByHashQuery: () => ({}),
}));
vi.mock('@/hooks/useEpochParamsQuery', () => ({
  useEpochParamsQuery: () => ({}),
}));
vi.mock('@/components/atoms/ViewExternalGovAction', () => ({
  ViewExternalGovAction: () => null,
}));
import { useGetVoteRationale } from '@/hooks/useGetVoteRationale';
import { GovActionVoteCard } from '@/components/dreps/votes/GovActionVoteCard';

const fixture = (
  fields: Omit<Partial<DRepGovActionVote>, 'proposal'> & {
    proposal?: Partial<DRepGovActionVote['proposal']>;
  },
) => fields as DRepGovActionVote;

describe('legacy vote card API compatibility', () => {
  it('does not call a missed vote Abstain or invent a type, date, status or rationale', () => {
    render(
      <GovActionVoteCard
        action={fixture({
          vote: 'Did not vote',
          status: 'unknown',
          time_voted: null,
          type: null,
          rationale: null,
          proposal: {
            title: 'An action',
            rationale: 'A proposal, not vote rationale',
          },
        })}
      />,
    );
    expect(screen.getByText('Did not vote')).toBeInTheDocument();
    expect(screen.getByText('No vote date')).toBeInTheDocument();
    expect(screen.getByText('Type unknown')).toBeInTheDocument();
    expect(screen.getByText('Status unknown')).toBeInTheDocument();
    expect(useGetVoteRationale).toHaveBeenLastCalledWith(null);
  });
  it('reads the new on-chain anchor URL, shows Date unknown and the server voting-open status', () => {
    render(
      <GovActionVoteCard
        action={fixture({
          vote: 'Yes',
          time_voted: null,
          rationale: { url: 'ipfs://chain', hash: 'hash' },
          status: 'voting_open',
          expiration_epoch: 30,
          proposal: { title: 'An action' },
        })}
      />,
    );
    expect(useGetVoteRationale).toHaveBeenLastCalledWith({
      url: 'ipfs://chain',
      hash: 'hash',
    });
    expect(screen.getByText('Date unknown')).toBeInTheDocument();
    expect(screen.getByText('Voting open until epoch 30')).toBeInTheDocument();
  });
});
