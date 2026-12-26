import { expect, test } from 'vitest';
import { bareRoutePatterns } from '@/i18n/bareRoutes';
import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import type {
  PublicFetcher,
  Query,
} from '../../../../packages/agent-tools/src/public-fetcher';
import {
  MAX_RESULT_CHARACTERS,
  runTool,
} from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded from api.1694.io on 26 December 2026. Large fields that no tool
// reads were cut; the payment addresses were kept, to prove they never pass.
import recorded from './fixtures/drepResponses.json';

const siteUrl = 'https://www.1694.io/en';
const drep = 'drep1yg7s3wsvh4jmmv5fys6hrsnrkch8x6zfamgd8nhfvhz5r2ctdy57k';
const { list, profile, votes, participation, rationaleRate } = recorded;
const drepRoutes = {
  dreps: list,
  [`dreps/${drep}/voter`]: profile,
  [`dreps/${drep}/governance-participation`]: participation,
  [`dreps/${drep}/rationale-rate`]: rationaleRate,
  [`dreps/${drep}/gov-actions-votes`]: votes,
};

/** Runs a tool against answers by route; a route without one is down. */
async function run(
  name: string,
  input: unknown,
  answers: Record<string, unknown> = {},
) {
  const requests: { path: string; query?: Query }[] = [];
  const fetcher: PublicFetcher = {
    async get(path, response, query) {
      const route = path.join('/');
      requests.push({ path: route, query });
      const answer = answers[route] ?? new ToolError('unavailable');
      if (answer instanceof Error) throw answer;
      return response.parse(answer);
    },
  };
  const tool = catalogue.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`No tool ${name}`);
  const outcome = await runTool(tool, input, { fetcher, siteUrl });
  const result = outcome.status === 'ok' ? outcome.result : undefined;
  return { outcome, result, requests };
}

const text = (length: number) => '"\\\n\u0001'.repeat(length / 4);

test('every tool is marked as untrusted content', () => {
  expect(catalogue.map(({ name, annotations }) => [name, annotations])).toEqual(
    ['search', 'list_dreps', 'get_drep', 'get_drep_votes'].map((name) => [
      name,
      { readOnly: true, untrustedContent: true },
    ]),
  );
});

test.each([
  ['search', { query: 'cardano' }, recorded.search],
  ['list_dreps', {}, drepRoutes],
  ['get_drep', { id: drep }, drepRoutes],
  ['get_drep_votes', { id: drep }, drepRoutes],
] as const)(
  '%s answers a recorded response in 1,500 characters, without payment data',
  async (name, input, answers) => {
    const { outcome, result } = await run(name, input, answers);
    expect(outcome.status).toBe('ok');
    const written = JSON.stringify(result);
    expect(written.length).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
    expect(written).not.toMatch(
      /payment|addr1|metadata|https?:\/\/(?!www\.1694\.io\/en)/i,
    );
  },
);

test('list_dreps gives short rows, the total and the number of pages', async () => {
  const { result, requests } = await run(
    'list_dreps',
    { query: ' lido ', status: 'active', sort: 'live_stake', page: 2 },
    drepRoutes,
  );
  expect(requests).toEqual([
    {
      path: 'dreps',
      query: {
        s: 'lido',
        onChainStatus: 'active',
        sort: 'live_stake',
        page: 2,
        perPage: 5,
      },
    },
  ]);
  expect(result).toMatchObject({
    url: `${siteUrl}/dreps/list`,
    total: 1045,
    page: 1,
    pages: 209,
    epoch: 676,
  });
  expect((result?.dreps as unknown[])[0]).toEqual({
    id: 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
    name: 'YUTA',
    verified: true,
    status: 'active',
    votingPowerAda: '494077319.387391',
    liveStakeAda: '494060407.965804',
    delegators: 2197,
  });
});

test('an empty DRep list is a result, and a failed one is an error', async () => {
  const empty = { ...list, data: [], totalItems: 0, totalPages: 0 };
  expect((await run('list_dreps', {}, { dreps: empty })).result).toMatchObject({
    dreps: [],
    total: 0,
  });
  expect((await run('list_dreps', {})).outcome).toMatchObject({
    status: 'error',
    error: { code: 'unavailable' },
  });
});

test('a DRep with unverified metadata has only a name, flagged as unverified', async () => {
  const listed = await run(
    'list_dreps',
    {},
    { dreps: recorded.unverifiedList },
  );
  expect(listed.result?.dreps).toMatchObject([
    { name: 'ChainIndexChat', verified: false },
  ]);

  const id = recorded.unverifiedProfile.view;
  const { result } = await run(
    'get_drep',
    { id },
    { ...drepRoutes, [`dreps/${id}/voter`]: recorded.unverifiedProfile },
  );
  expect(result).toMatchObject({ name: 'ChainIndexChat', verified: false });
  expect(result).not.toHaveProperty('objectives');

  const found = await run(
    'search',
    { query: 'chain', model: 'drep' },
    { dreps: recorded.unverifiedList },
  );
  expect(found.result?.results).toMatchObject([
    { hits: [{ title: 'ChainIndexChat', verified: false }] },
  ]);
});

test('get_drep gives the record, participation and rationale rate', async () => {
  const { result } = await run('get_drep', { id: drep }, drepRoutes);
  expect(result).toMatchObject({
    url: `${siteUrl}/dreps/${drep}`,
    id: drep,
    name: 'lidonation',
    verified: true,
    type: 'key',
    status: 'active',
    votingPowerAda: profile.voting_power,
    delegators: profile.delegation_vote_count,
    epoch: 676,
    objectives: { cut: true },
    participation: {
      voted: 61,
      actions: 162,
      ratePercent: 37.7,
      sinceEpoch: 518,
    },
    rationales: {
      votes: 72,
      withRationale: 0,
      ratePercent: 0,
      throughEpoch: 675,
    },
  });
  expect(result).not.toHaveProperty('unavailable');
});

test('get_drep names a figure it could not read, and says why one does not exist', async () => {
  const { result } = await run(
    'get_drep',
    { id: drep },
    {
      [`dreps/${drep}/voter`]: { ...profile, metadata_status: 'unavailable' },
      [`dreps/${drep}/governance-participation`]: {
        participation: null,
        total_actions: null,
        rate: null,
        reason: 'history_unverified',
        window: { registration_epoch: null },
      },
    },
  );
  expect(result).toMatchObject({
    profile: 'unavailable',
    participationReason: 'history_unverified',
    unavailable: ['rationales'],
  });
  expect(result).not.toHaveProperty('participation');
  expect(result).not.toHaveProperty('rationales');
});

test('get_drep reports a retired DRep, an unknown one and an outage', async () => {
  const route = `dreps/${drep}/voter`;
  const read = (answer: unknown) =>
    run('get_drep', { id: drep }, { ...drepRoutes, [route]: answer });
  expect((await read({ ...profile, retired: true })).result).toMatchObject({
    status: 'retired',
  });
  expect((await read(new ToolError('not_found'))).outcome).toEqual({
    status: 'not_found',
  });
  expect((await read(new ToolError('unavailable'))).outcome).toMatchObject({
    status: 'error',
  });
});

test('an automatic voting option has no voting record', async () => {
  const id = 'drep_always_abstain';
  const { result, requests } = await run(
    'get_drep',
    { id },
    { [`dreps/${id}/voter`]: recorded.automaticOption },
  );
  expect(requests.map(({ path }) => path)).toEqual([`dreps/${id}/voter`]);
  expect(result).toMatchObject({ id, name: null, type: 'automatic_option' });
  expect(result).not.toHaveProperty('unavailable');
  expect((await run('get_drep_votes', { id })).outcome).toMatchObject({
    error: { code: 'invalid_input' },
  });
});

test('get_drep_votes gives votes, totals and filters', async () => {
  const { result, requests } = await run(
    'get_drep_votes',
    {
      id: drep,
      vote: 'no',
      actionType: 'treasury_withdrawals',
      status: 'enacted',
      page: 3,
    },
    drepRoutes,
  );
  expect(requests).toEqual([
    {
      path: `dreps/${drep}/gov-actions-votes`,
      query: {
        vote: 'no',
        actionType: 'treasury_withdrawals',
        status: 'enacted',
        page: 3,
        perPage: 5,
      },
    },
  ]);
  const [first] = votes.data;
  expect(result).toMatchObject({
    url: `${siteUrl}/dreps/${drep}/votes`,
    total: 167,
    page: 1,
    totals: { yes: 44, no: 14, abstain: 3, didNotVote: 101 },
  });
  expect((result?.votes as unknown[])[0]).toEqual({
    actionId: first.proposal_id,
    title: expect.stringContaining(first.proposal.title.slice(0, 20)),
    actionStatus: 'voting_open',
    vote: 'no',
    votedOn: '2026-12-23',
    hasRationale: true,
  });
  expect(result).not.toHaveProperty('historyUnverified');
});

// Agents in the pilot (#850) had to search for the first and misread the second.
test('get_drep_votes says where an action has its page and what totals count', () => {
  const { description } = catalogue.find(
    ({ name }) => name === 'get_drep_votes',
  )!;
  expect(description).toContain('/cardano-governance-actions/{actionId}');
  expect(bareRoutePatterns).toContain('/cardano-governance-actions/[id]');
  expect(description).toContain('Totals ignore the filters');
  expect(description).toContain('open ones are not in them, voted on or not');
});

test('get_drep_votes says when the voting history is not confirmed', async () => {
  const { result } = await run(
    'get_drep_votes',
    { id: drep },
    {
      [`dreps/${drep}/gov-actions-votes`]: {
        ...votes,
        totals: null,
        history: 'unverified',
      },
    },
  );
  expect(result).toMatchObject({ historyUnverified: true });
  expect(result).not.toHaveProperty('totals');
});

// The votes route answers 503 for a DRep that does not exist.
test('get_drep_votes tells an unknown DRep from an outage', async () => {
  const route = `dreps/${drep}/voter`;
  const nobody = new ToolError('not_found');
  expect(
    (await run('get_drep_votes', { id: drep }, { [route]: nobody })).outcome,
  ).toEqual({ status: 'not_found' });
  expect(
    (await run('get_drep_votes', { id: drep }, { [route]: profile })).outcome,
  ).toMatchObject({ error: { code: 'unavailable' } });
});

test('get_drep_votes keeps the outage and its retry time when the record fails too', async () => {
  const { outcome } = await run(
    'get_drep_votes',
    { id: drep },
    {
      [`dreps/${drep}/gov-actions-votes`]: new ToolError('unavailable', 30),
      [`dreps/${drep}/voter`]: new ToolError('timeout'),
    },
  );
  expect(outcome).toMatchObject({
    error: { code: 'unavailable', retryAfterSeconds: 30 },
  });
  await expect(
    run(
      'get_drep_votes',
      { id: drep },
      { [`dreps/${drep}/voter`]: new Error('stop') },
    ),
  ).rejects.toThrow('stop');
});

// The API answers 400 for these.
test.each(['a', 'C&', '%%', ' '])(
  'list_dreps says what is wrong with the query "%s", without a request',
  async (query) => {
    const { outcome, requests } = await run('list_dreps', { query });
    expect(outcome).toMatchObject({
      error: {
        code: 'invalid_input',
        message: 'query: Expected at least two letters or numbers.',
      },
    });
    expect(requests).toEqual([]);
  },
);

test.each(['a b', '日本'])('list_dreps searches for "%s"', async (query) => {
  const { requests } = await run('list_dreps', { query }, drepRoutes);
  expect(requests).toMatchObject([{ query: { s: query } }]);
});

test.each(['drep1', 'lidonation', '../notes', `${drep}/activity`])(
  'refuses %s as a DRep ID, without a request',
  async (id) => {
    for (const name of ['get_drep', 'get_drep_votes']) {
      const { outcome, requests } = await run(name, { id });
      expect(outcome).toMatchObject({ error: { code: 'invalid_input' } });
      expect(requests).toEqual([]);
    }
  },
);

test('the longest and most escaped values still fit a result', async () => {
  const name = text(200);
  const ada = 45000000000.123456;
  const rows = Array.from({ length: 5 }, () => ({
    ...list.data[0],
    given_name: name,
    votingPower: ada,
    liveStake: ada,
    delegatorsCount: 99999999,
  }));
  const id = `drep_script1${'q'.repeat(53)}`;
  const answers = {
    dreps: { ...list, data: rows, totalPages: 99999, totalItems: 999999 },
    [`dreps/${id}/voter`]: {
      ...profile,
      given_name: name,
      objectives: text(4000),
      motivations: text(4000),
      qualifications: text(4000),
      metadata_status: 'loaded',
      voting_power: String(ada),
      live_stake: String(ada),
      delegation_vote_count: 99999999,
    },
    [`dreps/${id}/governance-participation`]: participation,
    [`dreps/${id}/rationale-rate`]: rationaleRate,
    [`dreps/${id}/gov-actions-votes`]: {
      ...votes,
      totalPages: 99999,
      totalItems: 999999,
      history: 'unverified',
      totals: { yes: 9999, no: 9999, abstain: 9999, didNotVote: 9999 },
      data: votes.data.map((row) => ({
        ...row,
        proposal_id: `gov_action1${'q'.repeat(61)}`,
        status: 'voting_open',
        vote: 'Abstain',
        time_voted: '2026-12-23T20:06:28.000Z',
        proposal: { title: text(200) },
      })),
    },
  };
  for (const [tool, input] of [
    ['list_dreps', {}],
    ['get_drep', { id }],
    ['get_drep_votes', { id }],
  ] as const) {
    const { result } = await run(tool, input, answers);
    // Leaves room for a site address longer than the production one.
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(
      MAX_RESULT_CHARACTERS - 25,
    );
  }
});

type Group = {
  model: string;
  total?: number;
  more?: boolean;
  scope?: string;
  error?: string;
  hits?: { title: string; url: string }[];
};
const groups = (result?: Record<string, unknown>) => result?.results as Group[];

test('search covers every model of the site search, with a link to each hit', async () => {
  const { result } = await run('search', { query: 'cardano' }, recorded.search);
  expect(result?.url).toBe(siteUrl);
  expect(groups(result).map(({ model }) => model)).toEqual([
    'drep',
    'governance_action',
    'budget_proposal',
    'survey',
    'entity',
    'mbo',
  ]);
  for (const { hits } of groups(result)) {
    expect(hits?.length).toBeGreaterThan(0);
    for (const { url } of hits ?? []) expect(url).toContain(`${siteUrl}/`);
  }
  expect(groups(result)[0]).toMatchObject({ total: 284, more: true });
  expect(groups(result)[2].scope).toBe('Intersect · Cardano Budget 2026');
});

test('searching one model reads only that model and gives more of it', async () => {
  const { result, requests } = await run(
    'search',
    { query: 'cardano', model: 'governance_action' },
    recorded.search,
  );
  expect(requests).toEqual([
    { path: 'governance-actions', query: { q: 'cardano', pageSize: 10 } },
  ]);
  expect(result?.url).toBe(`${siteUrl}/cardano-governance-actions`);
  expect(groups(result)[0].hits?.length).toBeGreaterThan(3);
});

test('search reports which model failed', async () => {
  const { result } = await run(
    'search',
    { query: 'cardano' },
    { ...recorded.search, dreps: new ToolError('unavailable', 30) },
  );
  const [failed, ...others] = groups(result);
  expect(failed).toEqual({
    model: 'drep',
    error: expect.stringMatching(/could not read.*30 seconds/),
  });
  for (const group of others) expect(group).not.toHaveProperty('error');
});

test('search fails when every model fails, and a cancelled one rejects', async () => {
  expect((await run('search', { query: 'cardano' })).outcome).toMatchObject({
    status: 'error',
    error: { code: 'unavailable' },
  });
  await expect(
    run(
      'search',
      { query: 'cardano' },
      { ...recorded.search, dreps: new Error('stop') },
    ),
  ).rejects.toThrow('stop');
});

test('search tells no match from a failure', async () => {
  const { result } = await run(
    'search',
    { query: 'zzzz', model: 'mbo' },
    recorded.search,
  );
  expect(groups(result)).toEqual([{ model: 'mbo', total: 0, hits: [] }]);
});
