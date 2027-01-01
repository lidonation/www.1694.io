vi.mock('@/components/proposals/ProposalComments', () => ({
  default: () => (
    <section data-testid="comments-slot">Comments integration</section>
  ),
}));
vi.mock('@/components/proposals/ProposalResponse', () => ({
  ProposalResponse: () => <div data-testid="response-slot" />,
}));
vi.mock('@/components/offline/SaveForOffline', () => ({
  SaveForOffline: ({ title }: { title: string }) => (
    <span data-testid="saved-title">{title}</span>
  ),
}));
import { expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { ProposalDetailClient } from '@/components/proposals/ProposalDetailClient';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import axiosInstance from '@/services/axiosInstance';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import german from '../../../messages/de.json';
import recorded from '../lib/mirWithdrawalsResponses.json';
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
  default: { get: vi.fn(() => Promise.resolve({ data: { stale: false } })) },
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

test('renders mainnet archive provenance, final counts and threaded comments with no write controls', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValueOnce({
    data: {
      archive: { network: 'mainnet', readOnly: true },
      data: [
        {
          id: 1,
          attributes: {
            comment_text: 'Historical comment',
            createdAt: '2025-04-04T00:00:00Z',
          },
        },
        {
          id: 2,
          attributes: {
            comment_text: 'Historical reply',
            comment_parent_id: 1,
            createdAt: '2025-04-05T00:00:00Z',
          },
        },
      ],
    },
  });
  const value = detailFromEnvelope({
    ...envelope,
    data: {
      id: 12,
      attributes: {
        bd_proposal_detail: {
          data: { attributes: { proposal_name: 'Archived proposal' } },
        },
      },
    },
    record: null,
    archive: { network: 'mainnet', readOnly: true, counts: { yes: 0, no: 4 } },
  })!;
  const { container } = renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalDetailClient id="12" seed={{ status: 'found', value }} />
    </QueryClientProvider>,
  );
  expect(
    screen.getByText(/2025 Cardano mainnet archive, not Preview/),
  ).toBeInTheDocument();
  expect(screen.getByText('Yes: 0 votes. No: 4 votes.')).toBeInTheDocument();
  expect(await screen.findByText('Historical comment')).toBeInTheDocument();
  expect(screen.getByText('Historical reply')).toBeInTheDocument();
  expect(screen.queryByTestId('comments-slot')).not.toBeInTheDocument();
  expect(screen.queryByTestId('response-slot')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /reply|publish|sign in/i }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test('a withdrawal is saved for offline under the title that the page shows', () => {
  const value = detailFromEnvelope({
    source: 'record',
    record: recorded.record,
  })!;
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalDetailClient
        id={recorded.record.id}
        seed={{ status: 'found', value }}
      />
    </QueryClientProvider>,
    'de',
    german,
  );
  const title = 'Überweisung, Epoche 374';
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
  expect(screen.getByTestId('saved-title')).toHaveTextContent(title);
});
