import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { renderUi } from './ui/helpers';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: { body: { comment: 'Verified vote rationale' } },
    }),
  },
}));
const ref: GovernanceReference = {
  id: 'gov_action1target',
  link: { id: 'ab'.repeat(32), index: 0 },
  found: true,
  vote: 'notVoted',
  type: 'info_action',
  status: 'voting_open',
  openUntilEpoch: 600,
  title: 'Action',
  votedAt: null,
  votedEpoch: null,
  voteTxHash: null,
  rationale: null,
};
test.each([
  [
    'voting_open',
    'Not voted yet',
    'This DRep has not voted on this action yet. Voting is still open.',
  ],
  ['expired', 'Did not vote', 'This DRep did not vote on this action.'],
  [
    'unknown',
    'No vote recorded',
    'No vote is recorded for this DRep on this action. Its status is unknown; voting may be open or closed.',
  ],
] as const)(
  'absent %s vote is honest, hollow, muted, without a date or rationale',
  (status, badge, copy) => {
    const { container } = renderUi(
      <QueryClientProvider client={new QueryClient()}>
        <GovernanceReferenceCard reference={{ ...ref, status }} muted />
      </QueryClientProvider>,
    );
    expect(screen.getByText(badge).parentElement).toHaveAttribute(
      'data-outlined',
      'true',
    );
    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(container.querySelector('article')).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(container.querySelector('time')).toBeNull();
    expect(screen.queryByText('No rationale published.')).toBeNull();
  },
);
test('server-seeded rationale renders immediately and target can start expanded', () => {
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <GovernanceReferenceCard
        reference={{
          ...ref,
          vote: 'yes',
          rationale: { url: 'https://example.org/a', hash: 'a' },
        }}
        initialRationale={{ body: { comment: 'Verified vote rationale' } }}
        rationaleExpanded
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText('Verified vote rationale')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});
