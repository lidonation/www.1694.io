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
test('loads ten votes using the existing search/filter/sort contract', async () => {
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
