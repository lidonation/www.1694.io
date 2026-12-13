import { expect, test } from 'vitest';
import {
  appliedDirectoryFilters,
  directoryCanonical,
  directoryMatchSortOptions,
  directoryQuery,
  directorySortChoices,
  directorySortOptions,
  parseDirectoryState,
} from '@/lib/directory';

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
test('without a search, sort, order, match and campaign fall back to the gateway order', () => {
  for (const [sort, s] of [
    ['votes', undefined],
    ['match', '  '],
  ])
    expect(
      parseDirectoryState(
        { s, sort, order: 'asc', campaign: 'claimed', on_chain: 'active' },
        true,
      ),
    ).toMatchObject({
      sort: 'voting_power',
      order: 'desc',
      campaignStatus: undefined,
      onChainStatus: 'active',
    });
});
test('a blank search can browse stored stake but not the other search-only sorts', () => {
  for (const allowMatch of [false, true])
    for (const query of ['', '   '])
      expect(directorySortChoices(query, allowMatch)).toEqual([
        'voting_power-desc',
        'live_stake-desc',
        'live_stake-asc',
      ]);
  expect(
    parseDirectoryState({ sort: 'live_stake', order: 'asc' }),
  ).toMatchObject({ sort: 'live_stake', order: 'asc' });
  expect(directorySortChoices('ada', false)).toEqual(directorySortOptions);
  expect(directorySortChoices('ada', true)).toEqual([
    ...directorySortOptions,
    ...directoryMatchSortOptions,
  ]);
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

test('a URL change keeps the other parameters, in place, and returns to page 1', () => {
  expect(
    directoryQuery('s=lovelace&page=3&on_chain=active', {
      on_chain: 'inactive',
    }),
  ).toBe('s=lovelace&page=1&on_chain=inactive');
  expect(
    directoryQuery('page=3&on_chain=active&sort=votes&order=asc', {
      on_chain: undefined,
    }),
  ).toBe('page=1&sort=votes&order=asc');
  expect(directoryQuery('', { s: 'ada' })).toBe('s=ada&page=1');
});

test('the eight sort options are the four measures, each descending then ascending', () => {
  expect(directorySortOptions).toEqual([
    'voting_power-desc',
    'voting_power-asc',
    'live_stake-desc',
    'live_stake-asc',
    'delegators-desc',
    'delegators-asc',
    'votes-desc',
    'votes-asc',
  ]);
});

test('applied filters are listed with their URL parameter, in toolbar order', () => {
  expect(appliedDirectoryFilters(parseDirectoryState({}))).toEqual([]);
  expect(
    appliedDirectoryFilters(
      parseDirectoryState({
        s: 'ada',
        include_retired: 'true',
        type: 'has_script',
        campaign: 'claimed',
        on_chain: 'inactive',
      }),
    ),
  ).toEqual([
    { key: 'onChainStatus', param: 'on_chain', value: 'inactive' },
    { key: 'campaignStatus', param: 'campaign', value: 'claimed' },
    { key: 'type', param: 'type', value: 'has_script' },
    { key: 'includeRetired', param: 'include_retired', value: 'true' },
  ]);
});

test.each([
  [{}, '', true],
  [{ page: '1' }, '', true],
  [{ page: '3' }, 'page=3', true],
  [{ sort: 'voting_power', order: 'desc', page: '2' }, 'page=2', true],
  [{ utm_source: 'x', gclid: 'y', page: '2' }, 'page=2', true],
  [{ on_chain: 'inactive', page: '2' }, 'on_chain=inactive&page=2', false],
  [{ on_chain: 'bogus' }, '', true],
  [{ s: 'ada & co' }, 's=ada+%26+co', false],
  [{ order: 'asc' }, '', true],
  [{ s: 'x', order: 'asc' }, 's=x&sort=voting_power&order=asc', false],
  [
    {
      order: 'asc',
      sort: 'votes',
      type: 'has_script',
      include_retired: 'true',
      campaign: 'unclaimed',
      on_chain: 'active',
      s: 'x',
      fbclid: 'z',
    },
    's=x&on_chain=active&campaign=unclaimed&type=has_script&include_retired=true&sort=votes&order=asc',
    false,
  ],
])(
  'canonical variant of %o is "%s", indexable %s',
  (params, query, indexable) => {
    expect(directoryCanonical(parseDirectoryState(params))).toEqual({
      query,
      indexable,
    });
  },
);
