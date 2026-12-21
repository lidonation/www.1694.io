import { afterEach, expect, test, vi } from 'vitest';
import {
  actionVoterBodies,
  actionVotesHref,
  votesCast,
} from '@/lib/actionVoters';
import { loadWhoVoted } from '@/lib/governanceActionPage';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';

const id = canonicalGovernanceActionId('ab'.repeat(32))!;
const zero = { yes: 0, no: 0, abstain: 0, didNotVote: 0 };
const vote = (
  voterId: string,
  choice: GovernanceActionVote['vote'] = 'yes',
): GovernanceActionVote => ({
  voterId,
  name: null,
  ticker: null,
  isScript: null,
  vote: choice,
  votingPowerLovelace: '1',
  powerEpoch: 600,
  powerSource: 'stored_vote' as const,
  epoch: 600,
  date: null,
  txHash: null,
  rationale: null,
  replacedVote: null,
});
const page = (
  items: GovernanceActionVote[],
  committee: typeof zero | null = { ...zero, yes: 6, didNotVote: 1 },
) => ({
  id: `${'ab'.repeat(32)}#0`,
  canonicalId: id,
  items,
  meta: {
    totalItems: items.length,
    currentPage: 1,
    itemsPerPage: 50,
    totalPages: 1,
  },
  counts: {
    dreps: { yes: 198, no: 8, abstain: 1, didNotVote: 0 },
    pools: { ...zero, no: 3 },
    committee,
  },
  committeeState: committee ? 'available' : 'unavailable',
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stub(respond: (url: URL) => Response) {
  const fetchMock = vi.fn(async (url: URL) => respond(url));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://fixture.test/api');
  return fetchMock;
}

test('bodies follow DReps, pools, committee order and drop DReps in the bootstrap phase', () => {
  expect(
    actionVoterBodies({
      votingBodies: ['committee', 'spo', 'drep'],
      bootstrapPhase: false,
    }),
  ).toEqual(['dreps', 'pools', 'committee']);
  expect(
    actionVoterBodies({
      votingBodies: ['drep', 'committee'],
      bootstrapPhase: null,
    }),
  ).toEqual(['dreps', 'committee']);
  expect(
    actionVoterBodies({
      votingBodies: ['drep', 'committee'],
      bootstrapPhase: true,
    }),
  ).toEqual(['committee']);
  expect(
    actionVoterBodies({ votingBodies: [], bootstrapPhase: false }),
  ).toEqual([]);
});

test('votes cast leave out committee members who did not vote', () => {
  expect(votesCast({ yes: 6, no: 1, abstain: 2, didNotVote: 4 })).toBe(9);
});

test('the votes page address names the chosen body unless it is the default, like its canonical', () => {
  expect(actionVotesHref(id, 'dreps', 'dreps')).toBe(
    `/cardano-governance-actions/${id}/votes`,
  );
  expect(actionVotesHref(id, 'committee', 'dreps')).toBe(
    `/cardano-governance-actions/${id}/votes?body=committee`,
  );
  expect(actionVotesHref(id, 'pools', 'pools')).toBe(
    `/cardano-governance-actions/${id}/votes`,
  );
  expect(actionVotesHref(id, 'dreps', 'pools')).toBe(
    `/cardano-governance-actions/${id}/votes?body=dreps`,
  );
});

test('requests the first 50 newest votes per body and leaves non-voting seats out of the preview', async () => {
  const drepRows = Array.from({ length: 50 }, (_, index) => ({
    ...vote(`drep-${index}`),
    epoch: 650 - index,
    votingPowerLovelace: String(index + 1),
  }));
  const fetchMock = stub((url) => {
    const body = url.searchParams.get('body');
    const items =
      body === 'dreps'
        ? drepRows
        : body === 'committee'
          ? [vote('committee-1'), vote('committee-2', null)]
          : [vote('pools-1')];
    return new Response(JSON.stringify(page(items)));
  });
  const read = await loadWhoVoted({
    id,
    votes: {
      votingBodies: ['drep', 'spo', 'committee'],
      bootstrapPhase: false,
      tallyState: 'open',
    },
  });
  // The DRep rationales read pages oldest-first; this test covers the preview.
  const urls = fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.searchParams.get('sort') === 'newest');
  expect(
    urls.map((url) => [
      url.pathname,
      url.searchParams.get('body'),
      url.searchParams.get('sort'),
      url.searchParams.get('pageSize'),
      url.searchParams.get('page'),
    ]),
  ).toEqual([
    [`/api/proposals/${id}/votes`, 'dreps', 'newest', '50', null],
    [`/api/proposals/${id}/votes`, 'pools', 'newest', '50', null],
    [`/api/proposals/${id}/votes`, 'committee', 'newest', '50', null],
  ]);
  expect(read).toEqual({
    kind: 'ok',
    bodies: [
      { body: 'dreps', cast: 207, rows: drepRows },
      { body: 'pools', cast: 3, rows: [vote('pools-1')] },
      { body: 'committee', cast: 6, rows: [vote('committee-1')] },
    ],
    rationales: { kind: 'ok', rows: [], truncated: false },
  });
});

test.each(['unknown', 'unavailable'] as const)(
  'does not request voter rows when the tally is %s',
  async (tallyState) => {
    const fetcher = stub(() => new Response('{}', { status: 503 }));
    expect(
      await loadWhoVoted({
        id,
        votes: { votingBodies: [], bootstrapPhase: null, tallyState },
      }),
    ).toEqual(
      tallyState === 'unavailable'
        ? { kind: 'unavailable' }
        : { kind: 'ok', bodies: [], rationales: null },
    );
    expect(fetcher).not.toHaveBeenCalled();
  },
);

test('an unknown committee has no count, and any failed read fails the card', async () => {
  stub(() => new Response(JSON.stringify(page([], null))));
  const record = {
    id,
    votes: {
      votingBodies: ['drep' as const, 'committee' as const],
      tallyState: 'open' as const,
      bootstrapPhase: false,
    },
  };
  expect(await loadWhoVoted(record)).toEqual({
    kind: 'ok',
    bodies: [
      { body: 'dreps', cast: 207, rows: [] },
      { body: 'committee', cast: null, rows: [] },
    ],
    rationales: { kind: 'ok', rows: [], truncated: false },
  });
  stub((url) =>
    url.searchParams.get('body') === 'committee'
      ? new Response('{}', { status: 503 })
      : new Response(JSON.stringify(page([]))),
  );
  expect(await loadWhoVoted(record)).toEqual({ kind: 'unavailable' });
});

const rationale = (url: string) => ({ url, hash: 'cd'.repeat(32) });

function rationalePages(totalPages: number, failPage?: number) {
  return stub((url) => {
    const sort = url.searchParams.get('sort');
    if (sort !== 'oldest') return new Response(JSON.stringify(page([])));
    const n = Number(url.searchParams.get('page') ?? '1');
    if (n === failPage) return new Response('{}', { status: 503 });
    const items = [
      { ...vote(`drep-${n}`), rationale: rationale(`ipfs://r${n}`) },
      vote(`silent-${n}`),
      { ...vote(`drep-${n}`, null), rationale: rationale('ipfs://gone') },
    ];
    // A voter repeated across pages (the list shifted) is listed once.
    if (n === 2)
      items.push({
        ...vote('drep-1', 'no'),
        rationale: rationale('ipfs://dup'),
      });
    const body = page(items);
    return new Response(
      JSON.stringify({ ...body, meta: { ...body.meta, totalPages } }),
    );
  });
}

const drepRecord = {
  id,
  votes: {
    votingBodies: ['drep' as const],
    tallyState: 'open' as const,
    bootstrapPhase: false,
  },
};

test('DRep rationales page oldest-first, keep one rationale per voter and skip rows without one', async () => {
  const fetchMock = rationalePages(2);
  const read = await loadWhoVoted(drepRecord);
  const oldest = fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.searchParams.get('sort') === 'oldest')
    .map((url) => [
      url.searchParams.get('body'),
      url.searchParams.get('pageSize'),
      url.searchParams.get('page') ?? '1',
    ]);
  expect(oldest).toEqual([
    ['dreps', '100', '1'],
    ['dreps', '100', '2'],
  ]);
  expect(read.kind === 'ok' && read.rationales).toEqual({
    kind: 'ok',
    rows: [
      { ...vote('drep-1'), rationale: rationale('ipfs://r1') },
      { ...vote('drep-2'), rationale: rationale('ipfs://r2') },
    ],
    truncated: false,
  });
});

test('DRep rationales stop at 10 pages and say the list is truncated', async () => {
  const fetchMock = rationalePages(12);
  const read = await loadWhoVoted(drepRecord);
  const pages = fetchMock.mock.calls.filter(
    ([url]) => url.searchParams.get('sort') === 'oldest',
  );
  expect(pages).toHaveLength(10);
  expect(read.kind === 'ok' && read.rationales).toMatchObject({
    kind: 'ok',
    truncated: true,
  });
});

test('a failed rationales page leaves rationales unavailable while the votes still load', async () => {
  rationalePages(3, 2);
  expect(await loadWhoVoted(drepRecord)).toEqual({
    kind: 'ok',
    bodies: [{ body: 'dreps', cast: 207, rows: [] }],
    rationales: { kind: 'unavailable' },
  });
});
