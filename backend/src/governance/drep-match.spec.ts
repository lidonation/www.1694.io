import { expect, it } from 'vitest';
import { compareDrepMatches, matchScore, matchForDrep } from './drep-match';
import type { DrepMatches } from './drep-match.contract';

it('returns counts even below five', () => {
  expect(matchScore(3, 5)).toEqual({
    matchedActions: 3,
    sharedActions: 5,
    percentage: 60,
  });
  expect(matchScore(1, 1)).toEqual({
    matchedActions: 1,
    sharedActions: 1,
    percentage: null,
  });
});

it.each(['ASC', 'DESC'])(
  'sorts exact ratios, ties and unscored rows (%s)',
  (order) => {
    const matches: DrepMatches = new Map([
      ['a', { percentage: 67, matchedActions: 4, sharedActions: 6 }],
      ['b', { percentage: 67, matchedActions: 67, sharedActions: 100 }],
      ['c', { percentage: 67, matchedActions: 8, sharedActions: 12 }],
      ['d', { percentage: null, matchedActions: 4, sharedActions: 4 }],
    ]);
    const ids = ['drep_always_abstain', 'd', 'e', 'b', 'a', 'c'];
    expect(
      ids.sort((a, b) =>
        compareDrepMatches(
          a,
          b,
          matchForDrep(matches, a),
          matchForDrep(matches, b),
          order,
        ),
      ),
    ).toEqual([
      ...(order === 'ASC' ? ['c', 'a', 'b'] : ['b', 'c', 'a']),
      'd',
      'e',
      'drep_always_abstain',
    ]);
  },
);
