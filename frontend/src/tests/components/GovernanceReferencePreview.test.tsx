import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { resetPreferences } from '@/lib/preferences/store';
import { renderUi } from './ui/helpers';

vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK: 'preview',
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));

test('on a preview build both links go to preview hosts', () => {
  resetPreferences();
  const hash = 'ab'.repeat(32);
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <GovernanceReferenceCard
        reference={{
          id: 'gov_action1abc',
          link: { id: hash, txHash: hash, index: 0 },
          found: true,
          vote: 'yes',
          type: 'info_action',
          status: 'enacted',
          openUntilEpoch: null,
          title: 'A title',
          votedAt: null,
          votedEpoch: null,
          voteTxHash: null,
          rationale: null,
        }}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('link', { name: /GovTool/ })).toHaveAttribute(
    'href',
    expect.stringMatching(/^https:\/\/preview\.gov\.tools\//),
  );
  expect(screen.getByRole('link', { name: /AdaStat/ })).toHaveAttribute(
    'href',
    expect.stringMatching(/^https:\/\/preview\.adastat\.net\//),
  );
});
