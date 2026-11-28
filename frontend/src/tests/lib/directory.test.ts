import { expect, test } from 'vitest';
import { parseDirectoryState } from '@/lib/directory';

test('a bare directory URL has page 1, descending voting power and no filters', () => {
  expect(parseDirectoryState({})).toEqual({
    query: '',
    page: 1,
    sort: 'voting_power',
    order: 'desc',
    onChainStatus: undefined,
    campaignStatus: undefined,
    includeRetired: undefined,
    type: undefined,
  });
});
test('all eight URL controls round-trip into the API state', () => {
  expect(
    parseDirectoryState({
      s: 'lovelace',
      page: '4',
      sort: 'votes',
      order: 'asc',
      on_chain: 'inactive',
      campaign: 'claimed',
      include_retired: 'true',
      type: 'has_script',
    }),
  ).toEqual({
    query: 'lovelace',
    page: 4,
    sort: 'votes',
    order: 'asc',
    onChainStatus: 'inactive',
    campaignStatus: 'claimed',
    includeRetired: 'true',
    type: 'has_script',
  });
});
test.each(['-1', '0', '1.5', 'Infinity', 'NaN', '9007199254740992'])(
  'invalid page %s falls back without a redirect',
  (page) => {
    expect(
      parseDirectoryState({
        page,
        sort: 'bad',
        order: 'bad',
        on_chain: 'bad',
        include_retired: 'false',
      }),
    ).toMatchObject({
      page: 1,
      sort: 'voting_power',
      order: 'desc',
      onChainStatus: undefined,
      includeRetired: undefined,
    });
  },
);
