import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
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

test.each(['govtool', 'adastat'] as const)(
  'on a preview build %s uses the local action and only the selected preview host',
  (view) => {
    resetPreferences();
    setPreference('governanceActionView', view);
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
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAccessibleName('View the action: A title');
    expect(links[0]).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/cardano-governance-actions\//),
    );
    expect(links[0]).not.toHaveAttribute('target');
    expect(links[1]).toHaveAttribute(
      'href',
      expect.stringContaining(
        view === 'govtool'
          ? 'https://preview.gov.tools/'
          : 'https://preview.adastat.net/',
      ),
    );
  },
);
