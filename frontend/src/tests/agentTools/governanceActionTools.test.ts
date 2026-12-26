import { expect, test } from 'vitest';
import {
  inputJsonSchema,
  outputJsonSchema,
} from '../../../../packages/agent-tools/src/catalogue';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
import { governanceActionsQuerySchema } from '../../../../packages/governance-core/src/governance-actions/governance-actions.schemas';
import { getTool, run, siteUrl } from './runRecorded';
// Recorded from api.1694.io on 26 December 2026. Fields that no tool reads and
// the ends of long texts were cut; the payment addresses were kept, to prove
// they never pass.
import recorded from './fixtures/governanceActionResponses.json';

const { list, open, enacted, expired, votes, rationales } = recorded;
const pages = `${siteUrl}/cardano-governance-actions`;
const action = (id: string) => `governance-actions/${id}`;
const votesOf = (id: string) => `proposals/${id}/votes`;
const rationaleRoute = 'dreps/vote-rationale';
const readRationale = ({ url }: Record<string, unknown>) =>
  (rationales as Record<string, unknown>)[String(url)] ??
  new ToolError('not_found');
const answers = {
  'governance-actions': list,
  [action(open.id)]: open,
  [action(enacted.id)]: enacted,
  [action(expired.id)]: expired,
  [votesOf(votes.id)]: votes,
  [rationaleRoute]: readRationale,
};
const read = (record: { id: string }, change: object = {}) =>
  run(
    'get_governance_action',
    { id: record.id },
    { [action(record.id)]: { ...record, ...change } },
  );
const escaped = (length: number) => '"\\\n\u0001'.repeat(length / 4);

test.each([
  ['list_governance_actions', {}],
  ['get_governance_action', { id: open.id }],
  ['get_governance_action', { id: enacted.id }],
  ['get_governance_action', { id: expired.id }],
  ['get_action_votes', { id: votes.id }],
] as const)(
  '%s answers a recorded response in 1,500 characters, without payment data',
  async (name, input) => {
    const { outcome, result } = await run(name, input, answers);
    expect(outcome.status).toBe('ok');
    const written = JSON.stringify(result);
    expect(written.length).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
    expect(written).not.toMatch(/stake1|addr1|deposit|lovelace|hash|ipfs:/i);
  },
);

test('list_governance_actions offers the filters of the API', () => {
  const { type, status, sort } = governanceActionsQuerySchema.shape;
  expect(
    inputJsonSchema(getTool('list_governance_actions')).properties,
  ).toMatchObject({
    type: { enum: type.unwrap().options },
    status: { enum: status.unwrap().options },
    sort: { enum: sort.unwrap().options, default: 'newest' },
  });
});

test('list_governance_actions passes its filters on and gives short rows', async () => {
  const { result, requests } = await run(
    'list_governance_actions',
    {
      query: ' treasury ',
      type: 'treasury-withdrawal',
      status: 'voting',
      sort: 'ending',
      page: 2,
    },
    answers,
  );
  expect(requests).toEqual([
    {
      path: 'governance-actions',
      query: {
        q: 'treasury',
        type: 'treasury-withdrawal',
        status: 'voting',
        sort: 'ending',
        page: 2,
        pageSize: 5,
      },
    },
  ]);
  expect(result).toMatchObject({ url: pages, total: 169, page: 1, pages: 34 });
  const [first, , info] = result?.actions as unknown[];
  expect(first).toEqual({
    id: open.id,
    title: expect.stringMatching(/^REVISED PROPOSAL: Withdraw ₳1,917,224.*…$/),
    type: 'treasury-withdrawal',
    status: 'voting',
    statusEpoch: 682,
    submittedEpoch: 675,
    withdrawalAda: '1917224',
  });
  expect(info).not.toHaveProperty('withdrawalAda');
});

// Agents that had only the ID searched again for the link (#850).
test('list_governance_actions says where the page of a row is', async () => {
  const { result } = await run(
    'get_governance_action',
    { id: open.id },
    answers,
  );
  const [, path] =
    /has its page at (\S+), after the language/.exec(
      getTool('list_governance_actions').description,
    ) ?? [];
  expect(`${siteUrl}${path?.replace('{id}', open.id)}`).toBe(result?.url);
});

test('an empty action list is a result, and a failed one is an error', async () => {
  const empty = { ...list, data: [], totalItems: 0, totalPages: 0 };
  expect(
    (await run('list_governance_actions', {}, { 'governance-actions': empty }))
      .result,
  ).toMatchObject({ actions: [], total: 0 });
  expect((await run('list_governance_actions', {})).outcome).toMatchObject({
    status: 'error',
    error: { code: 'unavailable' },
  });
});

const lifecycle = {
  ratifiedEpoch: undefined,
  enactedEpoch: undefined,
  expiredEpoch: undefined,
  droppedEpoch: undefined,
  expectedEnactmentEpoch: undefined,
  votingEndsOn: undefined,
};
// No action was ratified or dropped when these were recorded, so those two
// come from the enacted one.
const point = (epoch: number) => ({ epoch, date: null });
test.each([
  [
    'open',
    open,
    {
      status: 'voting',
      submittedEpoch: 675,
      expirationEpoch: 682,
      votingEndsOn: '2027-01-29',
    },
  ],
  [
    'ratified',
    {
      ...enacted,
      status: 'ratified',
      lifecycle: {
        ...enacted.lifecycle,
        enactment: null,
        expectedEnactment: point(654),
      },
    },
    {
      status: 'ratified',
      submittedEpoch: 646,
      expirationEpoch: 653,
      ratifiedEpoch: 653,
      expectedEnactmentEpoch: 654,
    },
  ],
  [
    'enacted',
    enacted,
    {
      status: 'enacted',
      submittedEpoch: 646,
      expirationEpoch: 653,
      ratifiedEpoch: 653,
      enactedEpoch: 654,
    },
  ],
  [
    'expired',
    expired,
    {
      status: 'expired',
      submittedEpoch: 668,
      expirationEpoch: 675,
      expiredEpoch: 675,
    },
  ],
  [
    'dropped',
    {
      ...enacted,
      status: 'dropped',
      lifecycle: {
        ...enacted.lifecycle,
        ratification: null,
        enactment: null,
        drop: point(650),
      },
    },
    { status: 'dropped', droppedEpoch: 650 },
  ],
])(
  'get_governance_action gives the status and epochs of an action that is %s',
  async (_status, record, expected) => {
    const { result } = await read(record);
    expect({ ...lifecycle, ...result }).toMatchObject({
      ...lifecycle,
      ...expected,
      url: `${pages}/${record.id}`,
      id: record.id,
      epoch: 676,
    });
  },
);

test('get_governance_action gives the tally of each voting body', async () => {
  const { result } = await read(open);
  expect(result).toMatchObject({
    type: 'treasury-withdrawal',
    withdrawalAda: '1917224',
    votes: [
      {
        body: 'dreps',
        yes: 23,
        no: 2,
        abstain: 0,
        yesPercent: 3.8,
        thresholdPercent: 67,
      },
      {
        body: 'committee',
        yes: 1,
        no: 0,
        abstain: 0,
        didNotVote: 6,
        yesPercent: 14.29,
        thresholdPercent: 66.67,
      },
    ],
  });
  expect(result).not.toHaveProperty('unavailable');
  expect(JSON.stringify(result)).not.toContain('notCounted');
});

// As in gov_action105mjyzm3spjppny2m776lwk5jnsuu07uva9tz0yg5u4nkf770rvsql5raht,
// where a member who voted had lost the seat by the time of the count.
test('get_governance_action leaves out committee votes that have no seat', async () => {
  const [dreps, committee] = open.votes.tallies;
  const [drepBallots, ballots] = open.votes.cast;
  const { result } = await read(open, {
    votes: {
      ...open.votes,
      tallies: [dreps, { ...committee, yes: 5, no: 1, abstain: 1 }],
      cast: [
        drepBallots,
        { ...ballots, yes: 5, no: 1, abstain: 0, didNotVote: null },
      ],
    },
  });
  const [, shown] = result?.votes as Record<string, unknown>[];
  expect(shown).toMatchObject({ yes: 5, no: 1, abstain: 0 });
  expect(shown).not.toHaveProperty('didNotVote');
});

// As in the Plomin hard fork, which the chain enacted without DRep votes.
test('get_governance_action says when DRep votes did not count', async () => {
  const [dreps, committee] = open.votes.tallies;
  const [drepBallots, ballots] = open.votes.cast;
  const { result } = await read(open, {
    votes: {
      ...open.votes,
      bootstrapPhase: true,
      tallies: [{ ...dreps, yesPercentage: null, threshold: null }, committee],
      cast: [{ ...drepBallots, yes: 0, no: 0, abstain: 0 }, ballots],
    },
  });
  const [first, second] = result?.votes as Record<string, unknown>[];
  expect(first).toMatchObject({
    body: 'dreps',
    yesPercent: null,
    notCounted: true,
  });
  expect(second).not.toHaveProperty('notCounted');
});

test('get_governance_action marks a long text as cut and gives a short one whole', async () => {
  const { result } = await read(open, {
    anchor: { ...open.anchor, motivation: 'Short.\n\nAnd whole.' },
  });
  const { abstract, motivation, rationale } = result as Record<
    string,
    { text: string; cut: boolean }
  >;
  expect(abstract.cut).toBe(true);
  expect(abstract.text).toMatch(/^The purpose of this proposal is.*…$/);
  expect(rationale.cut).toBe(true);
  expect(motivation).toEqual({ text: 'Short. And whole.', cut: false });
  // What the short text leaves goes to the long ones.
  expect(JSON.stringify(result).length).toBeGreaterThan(
    MAX_RESULT_CHARACTERS - 20,
  );
});

test.each([
  ['mismatch', 'ipfs://a', 'unverified'],
  ['unreachable', 'ipfs://a', 'unavailable'],
  [null, 'ipfs://a', 'unavailable'],
  [null, null, 'none'],
])(
  'get_governance_action says why there is no text (%s, %s)',
  async (state, url, document) => {
    const { result } = await read(open, {
      title: null,
      anchor: {
        state,
        url,
        hash: null,
        abstract: null,
        motivation: null,
        rationale: null,
      },
    });
    expect(result).toMatchObject({ title: null, document });
    expect(result).not.toHaveProperty('abstract');
  },
);

test('get_governance_action names the tally or amount it could not read', async () => {
  const { result } = await read(open, {
    votes: {
      tallyState: 'unavailable',
      bootstrapPhase: null,
      tallies: [],
      cast: [],
    },
    treasury: {
      ...open.treasury,
      withdrawals: [],
      withdrawalsAvailability: 'not published',
    },
  });
  expect(result).toMatchObject({ unavailable: ['votes', 'withdrawalAda'] });
  expect(result).not.toHaveProperty('votes');
  expect(result).not.toHaveProperty('withdrawalAda');
});

test('a malformed amount is a malformed answer, not a crash', async () => {
  const { outcome } = await read(open, {
    treasury: { ...open.treasury, withdrawals: [{ amountLovelace: '1.5' }] },
  });
  expect(outcome).toMatchObject({ error: { code: 'malformed_response' } });
});

test('get_action_votes gives who voted and the text of their rationale', async () => {
  const { result, requests } = await run(
    'get_action_votes',
    { id: votes.id },
    answers,
  );
  expect(requests[0]).toEqual({
    path: votesOf(votes.id),
    query: { body: 'dreps', sort: 'power', page: 1, pageSize: 3 },
  });
  expect(requests.slice(1)).toEqual(
    votes.items
      .filter(({ rationale }) => rationale)
      .map(({ rationale }) => ({
        path: rationaleRoute,
        query: { url: rationale?.url, hash: rationale?.hash },
      })),
  );
  expect(result).toMatchObject({
    url: `${pages}/${votes.id}/votes`,
    total: 186,
    page: 1,
    pages: 62,
    body: 'dreps',
    counts: { yes: 168, no: 8, abstain: 10 },
  });
  // The gateway does not count who did not vote, so 0 would be wrong.
  expect(result?.counts).not.toHaveProperty('didNotVote');
  const rows = result?.votes as Record<string, unknown>[];
  expect(rows[0]).toEqual({
    voterId: votes.items[0].voterId,
    name: votes.items[0].name,
    vote: votes.items[0].vote,
    votingPowerAda: expect.stringMatching(/^\d+(\.\d+)?$/),
    votedOn: votes.items[0].date.slice(0, 10),
    rationale: 'published',
    rationaleText: { text: expect.stringMatching(/.{40}…$/), cut: true },
  });
});

test('get_action_votes tells no rationale from one it could not read', async () => {
  const [first] = votes.items;
  const row = (rationale: unknown) => ({ ...first, rationale });
  const anchor = { url: 'ipfs://gone', hash: 'a'.repeat(64) };
  const runAnswer = (answer: unknown) =>
    run(
      'get_action_votes',
      { id: votes.id },
      {
        [votesOf(votes.id)]: {
          ...votes,
          items: [row(null), row({ ...anchor, hash: null }), row(anchor)],
        },
        [rationaleRoute]: answer,
      },
    );
  const { result, requests } = await runAnswer(new ToolError('unavailable'));
  expect(result?.votes).toMatchObject([
    { rationale: 'none' },
    { rationale: 'unavailable' },
    { rationale: 'unavailable' },
  ]);
  // Without a hash there is nothing to check the file against.
  expect(requests).toHaveLength(2);
  // A file that holds no text we can show.
  expect((await runAnswer({ body: { other: 1 } })).result?.votes).toMatchObject(
    [{}, {}, { rationale: 'unavailable' }],
  );
  // The route knows only the files of DReps' votes.
  expect(
    (await runAnswer(new ToolError('not_found'))).result?.votes,
  ).toMatchObject([
    { rationale: 'none' },
    { rationale: 'unavailable' },
    { rationale: 'linked' },
  ]);
  await expect(runAnswer(new Error('stop'))).rejects.toThrow('stop');
});

// The two tools count differently, and agents reported such a difference as a
// contradiction (#850).
test.each([
  ['get_governance_action', 'votes', 'get_action_votes'],
  ['get_action_votes', 'counts', 'get_governance_action'],
])('%s says why its %s differ from %s', (name, field, other) => {
  const { properties } = outputJsonSchema(getTool(name)) as {
    properties: Record<string, { description?: string }>;
  };
  expect(properties[field].description).toContain(other);
  expect(properties[field].description).toContain('retired');
});

test('one voter leaves room for more of the rationale', async () => {
  const [first] = votes.items;
  const { result, requests } = await run(
    'get_action_votes',
    { id: votes.id, query: first.voterId, vote: 'yes', sort: 'newest' },
    {
      [votesOf(votes.id)]: { ...votes, items: [first] },
      [rationaleRoute]: { body: { comment: 'word '.repeat(1000) } },
    },
  );
  expect(requests[0].query).toMatchObject({
    q: first.voterId,
    vote: 'yes',
    sort: 'newest',
  });
  const [{ rationaleText }] = result?.votes as {
    rationaleText: { text: string };
  }[];
  expect(rationaleText.text.length).toBeGreaterThan(800);
});

// The API answers 200 with no items when it cannot read the committee.
test('get_action_votes reports an unreadable committee as an error, not as no votes', async () => {
  const { outcome } = await run(
    'get_action_votes',
    { id: votes.id, body: 'committee' },
    { [votesOf(votes.id)]: recorded.committeeUnavailable },
  );
  expect(outcome).toMatchObject({
    status: 'error',
    error: {
      code: 'unavailable',
      message: expect.stringContaining('get_governance_action'),
    },
  });
});

test('a committee member without a ballot did not vote', async () => {
  const { result } = await run(
    'get_action_votes',
    { id: votes.id, body: 'committee' },
    {
      [votesOf(votes.id)]: {
        ...votes,
        counts: {
          ...votes.counts,
          committee: { yes: 6, no: 0, abstain: 0, didNotVote: 1 },
        },
        items: [
          {
            ...votes.items[0],
            voterId: 'cc_cold1abc',
            name: 'Tingvard',
            vote: null,
            votingPowerLovelace: null,
            date: null,
            rationale: null,
          },
        ],
      },
    },
  );
  expect(result).toMatchObject({
    counts: { yes: 6, didNotVote: 1 },
    votes: [
      {
        name: 'Tingvard',
        vote: 'did_not_vote',
        votingPowerAda: null,
        votedOn: null,
        rationale: 'none',
      },
    ],
  });
});

test('a pool without a name goes by its ticker', async () => {
  const { result } = await run(
    'get_action_votes',
    { id: votes.id, body: 'pools' },
    {
      [votesOf(votes.id)]: {
        ...votes,
        items: [{ ...votes.items[0], name: null, ticker: 'CH1' }],
      },
    },
  );
  expect(result?.votes).toMatchObject([{ name: 'CH1' }]);
});

const hash = open.identity.txHash;
test.each([open.id, hash, `${hash}#0`])(
  'reads an action by %s and links to its canonical page',
  async (id) => {
    const { result } = await run(
      'get_governance_action',
      { id },
      { [action(id)]: open },
    );
    expect(result).toMatchObject({ id: open.id, url: `${pages}/${open.id}` });
  },
);

test.each([
  'gov_action1',
  'withdraw',
  '../notes',
  `${open.id}/votes`,
  hash.slice(1),
  `${hash}#`,
])('refuses %s as an action ID, without a request', async (id) => {
  for (const name of ['get_governance_action', 'get_action_votes']) {
    const { outcome, requests } = await run(name, { id });
    expect(outcome).toMatchObject({ error: { code: 'invalid_input' } });
    expect(requests).toEqual([]);
  }
});

test('an unknown action is not found, and an outage is not', async () => {
  for (const [name, route] of [
    ['get_governance_action', action(open.id)],
    ['get_action_votes', votesOf(open.id)],
  ]) {
    const failed = async (error: ToolError) =>
      (await run(name, { id: open.id }, { [route]: error })).outcome;
    expect(await failed(new ToolError('not_found'))).toEqual({
      status: 'not_found',
    });
    expect(await failed(new ToolError('unavailable', 30))).toMatchObject({
      error: { code: 'unavailable', retryAfterSeconds: 30 },
    });
  }
});

test('the longest and most escaped values still fit a result', async () => {
  const id = `gov_action1${'q'.repeat(61)}`;
  const long = escaped(4000);
  const tally = {
    ...open.votes.tallies[0],
    yesPercentage: 33.333333,
    threshold: 66.666666,
  };
  const ballots = {
    yes: 99999,
    no: 99999,
    abstain: 99999,
    didNotVote: 99999,
  };
  const votingBodies = ['drep', 'spo', 'committee'];
  const record = {
    ...enacted,
    id,
    title: long,
    type: 'treasury-withdrawal',
    treasury: open.treasury,
    votes: {
      ...enacted.votes,
      bootstrapPhase: true,
      tallies: votingBodies.map((body) => ({ ...tally, body })),
      cast: votingBodies.map((body) => ({ ...ballots, body })),
    },
    anchor: {
      ...open.anchor,
      abstract: long,
      motivation: long,
      rationale: long,
    },
  };
  const longAnswers = {
    'governance-actions': {
      ...list,
      totalItems: 999999,
      totalPages: 99999,
      data: list.data.map((row) => ({
        ...row,
        id,
        title: long,
        type: 'treasury-withdrawal',
        status: 'ratified',
        withdrawalTotalLovelace: '999999999123456',
      })),
    },
    [action(id)]: record,
    [votesOf(id)]: {
      ...votes,
      canonicalId: id,
      meta: { totalItems: 999999, currentPage: 9999, totalPages: 99999 },
      items: votes.items.map((row) => ({
        ...row,
        voterId: `drep_script1${'q'.repeat(53)}`,
        name: long,
        vote: 'abstain',
        votingPowerLovelace: '45000000000123456',
        rationale: { url: 'ipfs://a', hash: 'a'.repeat(64) },
      })),
    },
    [rationaleRoute]: { body: { comment: long } },
  };
  for (const [name, input] of [
    ['list_governance_actions', {}],
    ['get_governance_action', { id }],
    ['get_action_votes', { id }],
  ] as const) {
    const { outcome, result } = await run(name, input, longAnswers);
    expect(outcome.status).toBe('ok');
    if (name === 'list_governance_actions')
      // Leaves room for a site address longer than the production one.
      expect(JSON.stringify(result).length).toBeLessThanOrEqual(
        MAX_RESULT_CHARACTERS - 25,
      );
    else expect(JSON.stringify(result)).toContain('"cut":true');
  }
});
