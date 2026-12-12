import { expect, test, vi } from 'vitest';
import { loadActionVotesPage } from '@/lib/actionVotesPage';
import { getGovernanceActionVotes } from '@/services/requests/governanceActions';
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionVotes: vi.fn(),
}));
const record = {
  id: 'action',
  title: 'Action',
  type: 'info' as const,
  votes: {
    votingBodies: ['drep', 'spo', 'committee'] as (
      'drep' | 'spo' | 'committee'
    )[],
    bootstrapPhase: false,
  },
};
test('forwards the validated body, search, vote, sort and page contract', async () => {
  vi.mocked(getGovernanceActionVotes).mockResolvedValueOnce({
    kind: 'unavailable',
  });
  const loaded = await loadActionVotesPage(record, {
    body: 'pools',
    q: ' Alice ',
    vote: 'no',
    sort: 'newest',
    page: '2',
  });
  expect(loaded.state).toEqual({
    body: 'pools',
    q: 'Alice',
    vote: 'no',
    sort: 'newest',
    page: 2,
  });
  expect(getGovernanceActionVotes).toHaveBeenLastCalledWith(
    'action',
    loaded.state,
  );
});
test('unknown body is dropped and bootstrap default cannot be DReps', async () => {
  vi.mocked(getGovernanceActionVotes).mockResolvedValue({
    kind: 'unavailable',
  });
  const bootstrap = {
    ...record,
    votes: { ...record.votes, bootstrapPhase: true },
  };
  const unknown = await loadActionVotesPage(bootstrap, { body: 'unknown' });
  expect(unknown.state.body).toBe('pools');
  expect(unknown.dropped).toContain('body');
  const ineligible = await loadActionVotesPage(bootstrap, {
    body: 'dreps',
    page: '5',
    vote: 'yes',
  });
  expect(ineligible.state).toMatchObject({
    body: 'pools',
    page: 1,
    vote: 'yes',
  });
});

test('an out-of-range page performs one bounded read of the last available page', async () => {
  const page = {
    id: 'action',
    canonicalId: 'action',
    items: [],
    meta: { totalItems: 15, currentPage: 99, itemsPerPage: 10, totalPages: 2 },
    counts: {
      dreps: { yes: 15, no: 0, abstain: 0, didNotVote: 0 },
      pools: { yes: 0, no: 0, abstain: 0, didNotVote: 0 },
      committee: null,
    },
    committeeState: 'unavailable' as const,
  };
  const read = vi.mocked(getGovernanceActionVotes).mockClear();
  read.mockResolvedValueOnce({ kind: 'ok', data: page }).mockResolvedValueOnce({
    kind: 'ok',
    data: { ...page, meta: { ...page.meta, currentPage: 2 } },
  });
  const loaded = await loadActionVotesPage(record, { page: '99' });
  expect(loaded.state.page).toBe(2);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith(
    'action',
    expect.objectContaining({ page: 2 }),
  );
});
