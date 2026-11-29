import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import ProposalCard from '@/components/molecules/ProposalCard';
import { renderUi } from './ui/helpers';

vi.mock('@/hooks/useUserCatalystParticipationQuery', () => ({
  useUserParticipationQuery: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useGetActionProposalPollQuery', () => ({
  useGetActionProposalPollQuery: () => ({ poll: [] }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: {} }),
}));
vi.mock('@/components/atoms/MarkdownParser', () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock('@/components/molecules/proposalVotesBadge', () => ({
  default: () => null,
}));

test.each([null, undefined, '', 'bad'])(
  'missing budget %s remains unavailable',
  (adaAmount) => {
    renderUi(<ProposalCard proposal={{ adaAmount }} />);
    expect(screen.getByTestId('budget-requested-amount')).toHaveTextContent(
      '—',
    );
  },
);

test('proposal budget preserves six decimal places before formatting', () => {
  renderUi(<ProposalCard proposal={{ adaAmount: '45000000000.123456' }} />);
  expect(
    screen.getByRole('img', { name: '₳\u00a045,000,000,000.123456' }),
  ).toBeInTheDocument();
});

test('a known zero budget stays zero', () => {
  renderUi(<ProposalCard proposal={{ adaAmount: 0 }} />);
  expect(screen.getByRole('img', { name: '₳\u00a00.00' })).toBeInTheDocument();
});
