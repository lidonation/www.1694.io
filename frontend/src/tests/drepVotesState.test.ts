import { expect, test } from 'vitest';
import { readVotesState, votesHref } from '@/lib/drepVotes';

test('reads validated URL state without a mirrored page', () => {
  expect(
    readVotesState(
      new URLSearchParams(
        'page=3&vote=did_not_vote&actionType=info_action&status=voting_open',
      ),
    ),
  ).toEqual({
    page: 3,
    filters: {
      vote: 'did_not_vote',
      actionType: 'info_action',
      status: 'voting_open',
    },
    action: undefined,
  });
  expect(
    readVotesState(new URLSearchParams('page=-1&vote=wrong&status=wrong')),
  ).toEqual({ page: 1, filters: {}, action: undefined });
  expect(
    readVotesState(new URLSearchParams('page=2&page=3&vote=yes&vote=no')).page,
  ).toBe(1);
});
test('navigation keeps locale and valid filters, dropping target and fragment', () => {
  const state = readVotesState(
    new URLSearchParams('page=3&vote=yes&action=gov_action1target'),
  );
  expect(votesHref('/de/dreps/a/votes', state, { page: 2 })).toBe(
    '/de/dreps/a/votes?vote=yes&page=2',
  );
  expect(
    votesHref('/de/dreps/a/votes', state, { filters: { vote: 'no' } }),
  ).toBe('/de/dreps/a/votes?vote=no&page=1');
});
