import { beforeEach, expect, test, vi } from 'vitest';
import { canonicalVotes, drepVoteActions } from '@/lib/drepVoteStructuredData';
import { readVotesState, votesRequest } from '@/lib/drepVotes';
import { profileTabGraph } from '@/lib/profileMetadata';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import type { SingleDRep } from '../../../types/api';
import type { DRepGovActionVote } from '../../../types/drep-votes';
import type { VotesOpening } from '../../../types/votes-tab';
import {
  VOTES_DREP,
  voteActionId,
  votesPage,
  votesRow,
} from '../fixtures/votes';

vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: vi.fn(),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (label: string) => label,
}));

const origin = 'https://www.1694.io';
const legacyId = 'drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m';
const agent = { '@id': `${origin}/dreps/${legacyId}#drep` };
const voted = (fields: Partial<DRepGovActionVote> = {}) => ({
  ...votesRow(1),
  ...fields,
});
const described = (index: number) => ({
  '@type': 'VoteAction',
  '@id': `${origin}/dreps/${legacyId}/votes#vote-${voteActionId(index)}`,
  agent,
  object: {
    '@id': `${origin}/cardano-governance-actions/${voteActionId(index)}#action`,
  },
  actionOption: 'Yes',
  endTime: '2026-11-01T10:00:00Z',
});

test.each(['Yes', 'No', 'Abstain'] as const)(
  'a %s vote says who voted, how, on what and when',
  (vote) => {
    expect(drepVoteActions(VOTES_DREP, [voted({ vote })])).toEqual([
      { ...described(1), actionOption: vote },
    ]);
  },
);

test('a row without a vote or a governance action is not a vote', () => {
  expect(
    drepVoteActions(VOTES_DREP, [
      voted({ vote: 'Did not vote' }),
      voted({
        gov_action_proposal_id: 'gov_action1broken',
        proposal_tx_hash: '',
      }),
    ]),
  ).toEqual([]);
});

test('every form of a DRep ID gives the same vote, and an automatic option none', () => {
  expect(drepVoteActions(legacyId, [voted()])).toEqual(
    drepVoteActions(VOTES_DREP, [voted()]),
  );
  expect(drepVoteActions('drep_always_abstain', [voted()])).toEqual([]);
});

const opening = (query: string, rest: Partial<VotesOpening> = {}) => ({
  request: votesRequest(readVotesState(new URLSearchParams(query))),
  rationales: {},
  page: votesPage(),
  ...rest,
});

test.each(['', 'page=1', 'utm_source=x', 'vote=unknown'])(
  'the default first page has votes to publish at "?%s"',
  (query) => {
    expect(canonicalVotes(opening(query))).toEqual(votesPage().data);
  },
);

test.each([
  'page=2',
  'vote=yes',
  'actionType=info_action',
  'status=enacted',
  'source=onchain',
  'source=offchain',
  `action=${voteActionId(1)}`,
])('another view has none at "?%s"', (query) => {
  expect(canonicalVotes(opening(query))).toEqual([]);
});

test('a failed read has none', () => {
  expect(
    canonicalVotes(opening('', { page: undefined, failed: true })),
  ).toEqual([]);
});

const drep = { view: VOTES_DREP, type: 'drep' } as SingleDRep;
const graph = (found: SingleDRep) => {
  vi.mocked(getPublicDRep).mockResolvedValue({ status: 'found', drep: found });
  return profileTabGraph(
    Promise.resolve({ locale: 'de', drepid: VOTES_DREP }),
    'votes',
    votesPage().data,
  );
};
beforeEach(() => vi.clearAllMocks());

test('the Votes tab publishes its votes beside the page and the breadcrumb', async () => {
  const nodes = (await graph(drep))?.['@graph'] ?? [];
  expect(nodes.map((node) => node['@type'])).toEqual([
    'WebPage',
    'BreadcrumbList',
    'VoteAction',
    'VoteAction',
  ]);
  expect(nodes.slice(2)).toEqual([described(1), described(3)]);
});

test('a vote with no known time leaves the time out', async () => {
  vi.mocked(getPublicDRep).mockResolvedValue({ status: 'found', drep });
  const data = await profileTabGraph(
    Promise.resolve({ locale: 'de', drepid: VOTES_DREP }),
    'votes',
    [voted({ time_voted: null })],
  );
  const { endTime: _, ...rest } = described(1);
  // toStrictEqual tells an omitted field from an undefined one.
  expect(data?.['@graph'].at(-1)).toStrictEqual(rest);
});

test('votes of an unverified DRep or an automatic option publish nothing', async () => {
  for (const unpublished of [
    { ...drep, unverified_name: 'Impostor' },
    { ...drep, metadata_status: 'unavailable' },
    { ...drep, view: 'drep_always_abstain', type: 'voting_option' },
    { ...drep, view: 'drep_always_no_confidence', type: 'voting_option' },
  ])
    expect(await graph(unpublished as SingleDRep)).toBeNull();
});
