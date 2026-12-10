import { describe, expect, test } from 'vitest';
import {
  actionTypes,
  actionStatuses,
  actionListSorts,
  actionBodies,
  actionVotes,
  actionVoteSorts,
  parseActionListParams,
  parseActionVotesParams,
  votesSearch,
  writeActionListParams,
  writeActionVotesParams,
} from '@/lib/governanceActionParams';

describe('governance action address state', () => {
  test('round-trips every list option with Unicode and reserved search characters', () => {
    for (const type of actionTypes)
      for (const status of actionStatuses)
        for (const sort of actionListSorts) {
          const state = { q: '基金 & # + 100%', type, status, sort, page: 7 };
          expect(parseActionListParams(writeActionListParams(state))).toEqual({
            state,
            dropped: [],
          });
        }
  });
  test('round-trips every votes option and uses the action-specific body default', () => {
    for (const body of actionBodies)
      for (const vote of actionVotes)
        for (const sort of actionVoteSorts) {
          const state = { q: 'Ada + λ', body, vote, sort, page: 3 };
          expect(
            parseActionVotesParams(
              writeActionVotesParams(state, {}, 'pools'),
              'pools',
            ),
          ).toEqual({ state, dropped: [] });
        }
    expect(parseActionVotesParams({}, 'committee').state.body).toBe(
      'committee',
    );
  });
  test('drops and names unknown, duplicated and oversized values without losing good state', () => {
    expect(
      parseActionListParams(
        new URLSearchParams(
          'q=ada&type=oops&status=no&sort=big&page=2&extra=x',
        ),
      ),
    ).toEqual({
      state: { q: 'ada', sort: 'newest', page: 2 },
      dropped: ['type', 'status', 'sort', 'extra'],
    });
    expect(
      parseActionVotesParams({
        q: 'name',
        body: 'x',
        vote: 'maybe',
        sort: 'big',
        page: '4',
      }),
    ).toEqual({
      state: { q: 'name', body: 'dreps', sort: 'power', page: 4 },
      dropped: ['body', 'vote', 'sort'],
    });
    expect(
      parseActionListParams({
        type: ['info', 'hard-fork'],
        q: 'a'.repeat(513),
      }).dropped.sort(),
    ).toEqual(['q', 'type']);
    for (const q of ['a'.repeat(129), 'a\u0007b'])
      expect(parseActionVotesParams({ q }).dropped).toEqual(['q']);
    expect(parseActionVotesParams({ q: ` ${'a'.repeat(128)} ` }).state.q).toBe(
      'a'.repeat(128),
    );
  });
  test.each([
    '0',
    '-1',
    'NaN',
    '1.2',
    '1e2',
    'Infinity',
    '9007199254740991',
    '',
  ])('normalizes invalid page %s to 1', (page) => {
    expect(parseActionListParams({ page }).state.page).toBe(1);
    expect(parseActionVotesParams({ page }).state.page).toBe(1);
  });
  test('changing search/filter/sort resets page, but a page-only change preserves filters', () => {
    const list = parseActionListParams({
      q: 'ada',
      type: 'info',
      page: '8',
    }).state;
    for (const changes of [
      { q: 'new' },
      { type: 'hard-fork' as const },
      { status: 'expired' as const },
      { sort: 'oldest' as const },
    ]) {
      expect(writeActionListParams(list, changes).has('page')).toBe(false);
    }
    const votes = parseActionVotesParams({
      q: 'name',
      body: 'pools',
      vote: 'no',
      page: '8',
    }).state;
    for (const changes of [
      { q: '' },
      { body: 'committee' as const },
      { vote: undefined },
      { sort: 'newest' as const },
    ]) {
      expect(writeActionVotesParams(votes, changes).has('page')).toBe(false);
    }
    expect(writeActionVotesParams(votes, { page: 2 }).toString()).toBe(
      'body=pools&vote=no&q=name&page=2',
    );
    expect(writeActionListParams(list, { page: 2 }).get('type')).toBe('info');
  });
  test('canonical writers omit defaults and preserve an unchanged page', () => {
    expect(
      writeActionListParams(parseActionListParams({}).state).toString(),
    ).toBe('');
    expect(
      writeActionVotesParams(
        parseActionVotesParams({}, 'pools').state,
        {},
        'pools',
      ).toString(),
    ).toBe('');
    const state = parseActionListParams({ q: 'ada', page: '2' }).state;
    expect(writeActionListParams(state, { q: 'ada' }).get('page')).toBe('2');
  });

  test('turns a pasted control character into a space the votes URL keeps', () => {
    for (const [typed, q] of [
      ['Ali\tce', 'Ali ce'],
      ['\tAlice\u0000', 'Alice'],
      ['  drep1x  ', 'drep1x'],
    ]) {
      expect(votesSearch(typed)).toBe(q);
      expect(parseActionVotesParams({ q: votesSearch(typed) }).state.q).toBe(q);
    }
  });
});
