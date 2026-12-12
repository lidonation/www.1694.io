import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  DirectoryMatchProvider,
  useDirectoryMatch,
} from '@/components/directory/DirectoryMatchProvider';
import { parseDirectoryState } from '@/lib/directory';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useGovernanceSession: () => ({
    data: { role: 'delegator', credential: 'fixture', expiresAt: '2099-01-01' },
    isError: false,
    isPending: false,
  }),
}));

function MatchState() {
  const match = useDirectoryMatch()!;
  return (
    <>
      <output>{match.showColumn ? 'Column visible' : 'No column'}</output>
      {match.failed && <button onClick={match.retry}>Retry Match</button>}
    </>
  );
}

test('only a previously eligible session keeps its Match column on failure', async () => {
  get.mockReset();
  get
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({
      data: {
        matchEligible: true,
        data: [],
        totalItems: 0,
        currentPage: 1,
        totalPages: 0,
      },
    })
    .mockRejectedValueOnce(new Error('Unavailable'));
  const client = new QueryClient();
  const view = (page: string) => (
    <QueryClientProvider client={client}>
      <DirectoryMatchProvider state={parseDirectoryState({ page })}>
        <MatchState />
      </DirectoryMatchProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(view('1'));
  const retry = await screen.findByRole('button', { name: 'Retry Match' });
  expect(screen.getByText('No column')).toBeInTheDocument();
  fireEvent.click(retry);
  // Wait for confirmed eligibility before changing the page.
  await screen.findByText('Column visible');
  rerender(view('2'));
  await screen.findByRole('button', { name: 'Retry Match' });
  expect(screen.getByText('Column visible')).toBeInTheDocument();
});
