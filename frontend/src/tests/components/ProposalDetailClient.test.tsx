vi.mock('@/components/proposals/ProposalComments', () => ({
  default: () => (
    <section data-testid="comments-slot">Comments integration</section>
  ),
}));
vi.mock('@/components/proposals/ProposalResponse', () => ({
  ProposalResponse: () => null,
}));
import { expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { ProposalDetailClient } from '@/components/proposals/ProposalDetailClient';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
vi.mock('@/services/requests/getProposalDetail', () => ({
  getProposalDetail: vi.fn(),
}));
vi.mock('@/hooks/useUserCatalystParticipationQuery', () => ({
  useUserParticipationQuery: () => ({ data: { proposals: undefined } }),
}));
vi.mock('@/services/requests/getActionProposalPoll', () => ({
  getActionProposalPoll: () => Promise.resolve({ data: null }),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: () => Promise.resolve({ data: { stale: false } }) },
}));
test('failed retry retains an identifiable last-good proposal and invalid Catalyst data never renders NaN', async () => {
  vi.mocked(getProposalDetail).mockResolvedValue({ status: 'failed' });
  const value = { ...detailFromEnvelope(envelope)!, sourceFailed: true };
  const { container } = renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProposalDetailClient id="20" seed={{ status: 'found', value }} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(getProposalDetail).toHaveBeenCalledOnce());
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Libraries for all',
  );
  expect(
    screen.getByText('No Catalyst record has been imported for this proposer.'),
  ).toBeInTheDocument();
  expect(document.body.textContent).not.toContain('NaN');
  expect(screen.getByTestId('comments-slot')).toBeInTheDocument();
  await expectNoAxeViolations(container);
});
