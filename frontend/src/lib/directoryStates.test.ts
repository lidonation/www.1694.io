import { directoryRouteCanonical, parseDirectoryState } from './directory';
import { expect, test } from 'vitest';
import {
  hasUnavailableNames,
  type DirectoryMetadataStatus,
} from './directoryStates';

test.each([
  [10, 5, true],
  [10, 4, false],
  [7, 4, true],
  [7, 3, false],
  [0, 0, false],
  [1, 1, false],
  [2, 2, false],
  [3, 3, true],
])(
  'names warning at %s rows with %s unavailable',
  (count, missing, expected) => {
    const rows = Array.from({ length: Number(count) }, (_, i) => ({
      metadataStatus: (i < Number(missing)
        ? 'unavailable'
        : 'none') as DirectoryMetadataStatus,
    }));
    expect(hasUnavailableNames(rows)).toBe(expected);
  },
);

test('Match sort parses only for eligible viewers; both variants are noindex', () => {
  for (const order of ['asc', 'desc']) {
    const params = {
      s: 'ada',
      sort: 'match',
      order,
      page: '2',
      on_chain: 'active',
    };
    expect(parseDirectoryState(params)).toMatchObject({
      sort: 'voting_power',
      order: 'desc',
      page: 2,
      onChainStatus: 'active',
    });
    expect(parseDirectoryState(params, true)).toMatchObject({
      sort: 'match',
      order,
    });
    expect(directoryRouteCanonical(params)).toEqual({
      indexable: false,
      query: `s=ada&on_chain=active&sort=match&order=${order}&page=2`,
    });
  }
});
