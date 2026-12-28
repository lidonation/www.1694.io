import { describe, expect, test } from 'vitest';
import { bareRoutePatterns } from '@/i18n/bareRoutes';
import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded from api.1694.io on 26 December 2026. Large fields that no tool
// reads were cut; the wallet addresses were kept, to prove they never pass.
import recorded from './fixtures/budgetResponses.json';
import { run, siteUrl } from './runRecorded';

const { record } = recorded.record;
const moduleId = '69e7a834d6a29288536b1200';
const page = `${siteUrl}/cardano-governance-proposals`;
const listRoutes = {
  'actions-proposals': recorded.list,
  'actions-proposals/freshness': recorded.freshness,
  'funding-groups': recorded.groups,
};
const ballotRoute = `actions-proposals/${record.ekklesiaId}/poll/tally`;

/** The answers behind one proposal, with changes to its record. */
const proposalRoutes = (
  change: Record<string, unknown> = {},
  more: Record<string, unknown> = {},
) => ({
  'actions-proposals': recorded.recordList,
  'actions-proposals/freshness': recorded.freshness,
  [`actions-proposals/records/${moduleId}`]: {
    record: { ...record, ...change },
  },
  [ballotRoute]: recorded.ballot,
  ...more,
});
const get = (
  change?: Record<string, unknown>,
  more?: Record<string, unknown>,
) => run('get_budget_proposal', { id: moduleId }, proposalRoutes(change, more));

const long = '"\\\n\u0001'.repeat(100);
const voter = 'drep1yg7s3wsvh4jmmv5fys6hrsnrkch8x6zfamgd8nhfvhz5r2ctdy57k';
const govtoolTally = {
  proposalId: '42',
  pollId: '7',
  state: 'live',
  snapshot: null,
  shareBasis: 'known_power',
  totalPowerAda: '300',
  responders: [
    { id: '1', drepId: voter, vote: true, createdAt: null, powerAda: '200' },
  ],
  yes: {
    count: 2,
    powerAda: '200.5',
    unknownPowerCount: 1,
    sharePercent: '66.8333',
  },
  no: {
    count: 1,
    powerAda: '99.5',
    unknownPowerCount: 0,
    sharePercent: '33.1667',
  },
};
const govtoolRoute = 'actions-proposals/42/poll/tally';
const govtoolRecord = {
  cycle: { ...record.cycle, state: 'open' },
  poll: { proposalId: '42' },
  upstreamPoll: null,
};

// Rows have no room for a link, and a # left in an ID would cut its address.
test('the tools say where a proposal and its governance action have their page', () => {
  const [list, get] = ['list_budget_proposals', 'get_budget_proposal'].map(
    (name) => catalogue.find((tool) => tool.name === name)!,
  );
  expect(list.description).toContain('/cardano-governance-proposals/{id}');
  expect(list.description).toContain('%23');
  expect(bareRoutePatterns).toContain('/cardano-governance-proposals/[id]');
  expect(get.output.shape.action.description).toContain(
    '/cardano-governance-actions/{id}',
  );
  expect(bareRoutePatterns).toContain('/cardano-governance-actions/[id]');
});

describe('list_budget_proposals', () => {
  test('gives short rows of the current round, its source and its age', async () => {
    const { result, requests } = await run(
      'list_budget_proposals',
      {},
      listRoutes,
    );
    expect(result).toMatchObject({
      url: `${page}?group=intersect&cycle=cardano-budget-2026`,
      group: 'intersect',
      round: 'cardano-budget-2026',
      roundState: 'closed',
      total: 69,
      page: 1,
      pages: 18,
      freshness: {
        source: 'Intersect and Ekklesia',
        readAt: '2026-12-18T10:20:01.319Z',
        final: true,
        stale: false,
      },
    });
    expect(result?.proposals).toHaveLength(4);
    expect((result?.proposals as unknown[])[0]).toEqual({
      id: '69e21a177a2045bdd2281d1a',
      title: 'The Marketing Powered Demand Engine for Cardano',
      proposedBy: 'Serviceplan Group',
      requestedAda: '20871418',
      poll: { yesSharePercent: 34.33, responses: 95 },
      comments: 29,
    });
    expect(requests.map(({ path }) => path)).toEqual([
      'actions-proposals',
      'actions-proposals/freshness',
    ]);
  });

  test('sends the filters and takes its page from the longer page of the API', async () => {
    const { result, requests } = await run(
      'list_budget_proposals',
      {
        query: ' mcp ',
        round: 'cardano-budget-2026',
        onChain: false,
        sort: 'requested_ada',
        page: 6,
      },
      listRoutes,
    );
    expect(requests[0].query).toEqual({
      group: 'intersect',
      cycle: 'cardano-budget-2026',
      search: 'mcp',
      onchain: 'not-linked',
      sort: 'budget',
      page: 2,
    });
    expect(result?.proposals).toMatchObject(
      recorded.list.data.slice(8, 12).map(({ id }) => ({ id })),
    );
  });

  test('shows the governance action of a proposal and the award of a grant', async () => {
    const onChain = await run(
      'list_budget_proposals',
      { onChain: true },
      { ...listRoutes, 'actions-proposals': recorded.onChainList },
    );
    expect(onChain.requests[0].query).toMatchObject({ onchain: 'linked' });
    expect(onChain.result?.proposals).toMatchObject(
      recorded.onChainList.data.map(({ id, action }) => ({
        id,
        actionStatus: action.status,
      })),
    );

    const grants = await run(
      'list_budget_proposals',
      { round: 'intersect-grants-2024' },
      {
        'actions-proposals': recorded.grantList,
        'actions-proposals/freshness': recorded.grantFreshness,
      },
    );
    expect(grants.result?.freshness).toMatchObject({
      source: 'Records kept by 1694.io',
      readAt: '2026-12-20',
    });
    expect((grants.result?.proposals as unknown[])[0]).toEqual({
      id: 'intersect-grants-2024-adam-rusch',
      kind: 'grant',
      title: 'Adam Rusch',
      proposedBy: 'Adam Rusch',
      awardedAda: '21100',
      poll: null,
      comments: null,
    });
  });

  test('refuses an unknown round with the known ones, instead of answering another', async () => {
    const answers = { ...listRoutes, 'actions-proposals': recorded.corrected };
    const known = await run(
      'list_budget_proposals',
      { round: 'nope' },
      answers,
    );
    expect(known.outcome).toMatchObject({
      status: 'error',
      error: {
        code: 'invalid_input',
        message: expect.stringContaining('2025-cardano-budget'),
      },
    });
    const { outcome } = await run(
      'list_budget_proposals',
      { round: 'nope' },
      { ...answers, 'funding-groups': new ToolError('unavailable') },
    );
    expect(outcome).toMatchObject({
      error: { code: 'invalid_input', message: 'No such round of intersect.' },
    });
  });

  test('refuses an unknown group without naming one that has no rounds', async () => {
    const { outcome } = await run(
      'list_budget_proposals',
      { group: 'nope' },
      {
        ...listRoutes,
        'actions-proposals': {
          ...recorded.corrected,
          corrections: { group: 'nope' },
        },
      },
    );
    expect(outcome).toMatchObject({
      error: {
        code: 'invalid_input',
        message:
          'No such group. Known: alphagrowth, amaru, cardano-builder-dao, intersect.',
      },
    });
  });

  test('says why the API refuses a group without rounds or without a poll', async () => {
    const { outcome } = await run(
      'list_budget_proposals',
      { group: 'amaru', sort: 'yes_share' },
      { ...listRoutes, 'actions-proposals': new ToolError('invalid_input') },
    );
    expect(outcome).toMatchObject({
      error: {
        code: 'invalid_input',
        message: expect.stringMatching(/no funding rounds.*yes_share/),
      },
    });
  });

  test('an empty list is a result, and a failed or unreadable one is an error', async () => {
    const answer = (data: unknown[], total: number) =>
      run(
        'list_budget_proposals',
        {},
        {
          ...listRoutes,
          'actions-proposals': { ...recorded.list, data, total },
        },
      );
    expect((await answer([], 0)).result).toMatchObject({
      total: 0,
      proposals: [],
    });
    const [row] = recorded.list.data;
    const broken = {
      ...row,
      requested: { availability: 'reported', value: -1 },
    };
    expect((await answer([broken], 1)).outcome).toMatchObject({
      error: { code: 'malformed_response' },
    });
    expect((await run('list_budget_proposals', {})).outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });

  test('a page of the longest rows still fits', async () => {
    const data = recorded.onChainList.data.map((row) => ({
      ...row,
      title: long,
      kind: 'programme',
      vendor: { value: long },
      requested: { availability: 'reported', value: 45_123_456_789.123456 },
      action: { ...row.action, status: long },
      upstream: { withdrawn: true },
      commentsCount: 12_345,
    }));
    const { result } = await run(
      'list_budget_proposals',
      {},
      { ...listRoutes, 'actions-proposals': { ...recorded.list, data } },
    );
    expect(result?.proposals).toHaveLength(4);
  });
});

describe('get_budget_proposal', () => {
  test('describes a recorded proposal with its certified ballot', async () => {
    const { result } = await get();
    expect(result).toMatchObject({
      url: `${page}/${encodeURIComponent(record.id)}`,
      id: record.id,
      proposedBy: 'IntersectMBO',
      group: 'intersect',
      round: 'cardano-budget-2026',
      step: 'Stage 4 - Execution and Monitoring',
      requestedAda: '25400000',
      awardedAda: '25400000',
      action: { id: record.action.id, status: 'enacted' },
      polls: [
        {
          source: 'ekklesia_ballot',
          state: 'certified',
          certifiedOn: '2026-06-19',
          yesSharePercent: 91.02,
          thresholdPercent: 67,
          thresholdMet: true,
          yes: { votes: 61, powerAda: '3458842314.492132' },
          no: { votes: 19, powerAda: '341031317.512749' },
          abstain: { votes: 17, powerAda: '796112359.988629' },
        },
      ],
      comments: 28,
      freshness: { source: 'Intersect and Ekklesia', final: true },
      summary: { cut: true },
    });
    expect(result).not.toHaveProperty('unavailable');
    const written = JSON.stringify(result);
    expect(written.length).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
    expect(written).not.toMatch(/stake1|addr1|drep1|recipient|\$schema/);
  });

  test.each([
    ['closed', { state: 'live' }, 'closed'],
    ['open', { state: 'live' }, 'open'],
    ['closed', { state: 'live', historicalFinal: true }, 'final'],
  ])(
    'in a round that is %s, a ballot that says %j is %s',
    async (round, tally, state) => {
      const { result } = await get(
        { cycle: { ...record.cycle, state: round } },
        { [ballotRoute]: { ...recorded.ballot, ...tally, certifiedAt: null } },
      );
      expect(result?.polls).toMatchObject([{ state }]);
      expect((result?.polls as unknown[])[0]).not.toHaveProperty('certifiedOn');
    },
  );

  test('gives an open poll without its voters', async () => {
    const { result } = await get(govtoolRecord, {
      [govtoolRoute]: govtoolTally,
    });
    expect(result?.polls).toEqual([
      {
        source: 'govtool_poll',
        state: 'open',
        yesSharePercent: 66.83,
        yes: { votes: 2, powerAda: '200.5', unknownPower: 1 },
        no: { votes: 1, powerAda: '99.5' },
      },
    ]);
    expect(JSON.stringify(result)).not.toContain(voter);
  });

  test('a poll without a final result is closed, and its power is not known', async () => {
    const side = {
      count: 1,
      powerAda: null,
      unknownPowerCount: 1,
      sharePercent: null,
    };
    const { result } = await get(
      { ...govtoolRecord, cycle: record.cycle },
      {
        [govtoolRoute]: {
          ...govtoolTally,
          state: 'pending',
          yes: side,
          no: side,
        },
      },
    );
    expect(result?.polls).toMatchObject([
      { state: 'closed', yesSharePercent: null, yes: { powerAda: null } },
    ]);
  });

  test('tells no poll from a poll it could not read', async () => {
    const none = await get({ upstreamPoll: null });
    expect(none.result).toMatchObject({ polls: [] });
    expect(none.result).not.toHaveProperty('unavailable');
    const missing = await get(govtoolRecord, {
      [govtoolRoute]: new ToolError('not_found'),
    });
    expect(missing.result).toMatchObject({ polls: [] });
    expect(missing.result).not.toHaveProperty('unavailable');

    const failed = [
      await get({}, { [ballotRoute]: new ToolError('unavailable') }),
      await get({ ekklesiaId: null }),
      await get(govtoolRecord),
      await get({ ...govtoolRecord, poll: {} }),
      // The round has closed, so a poll cannot be live.
      await get(
        { ...govtoolRecord, cycle: record.cycle },
        { [govtoolRoute]: govtoolTally },
      ),
    ];
    for (const { result } of failed)
      expect(result).toMatchObject({ polls: [], unavailable: ['polls'] });
  });

  test('names an action and a number of comments it could not read', async () => {
    const { result } = await get(
      {
        action: { id: record.id, availability: 'unavailable', reason: 'Down.' },
      },
      { 'actions-proposals': new ToolError('timeout') },
    );
    expect(result).toMatchObject({
      title: record.title,
      action: { id: record.id },
      comments: null,
      unavailable: ['action', 'comments'],
    });
  });

  test('describes a grant, which has no poll and no number of comments', async () => {
    const { result } = await run(
      'get_budget_proposal',
      { id: 'intersect-grants-2024-adam-rusch' },
      {
        'actions-proposals': recorded.grantList,
        'actions-proposals/freshness': recorded.grantFreshness,
        'actions-proposals/records/intersect-grants-2024-adam-rusch':
          recorded.grantRecord,
      },
    );
    expect(result).toMatchObject({
      kind: 'grant',
      awardedAda: '21100',
      step: 'Complete',
      sourceUrl:
        'https://intersect.gitbook.io/intersect-community-grants/cohort-4/drep-pioneer-program',
      polls: [],
      comments: null,
    });
    expect(result).not.toHaveProperty('unavailable');
    expect(result).not.toHaveProperty('requestedAda');
  });

  test('describes a request to a DAO with its member vote', async () => {
    const source = 'https://www.clarity.vote/vote';
    const { result } = await get({
      upstreamText: undefined,
      memberRequest: {
        summary: 'Build an API for on-chain challenges.',
        usd: 85000,
        votes: { yes: 19, no: 15, abstain: 4 },
        outcome: 'no-funds-left',
        source: { url: source },
      },
    });
    expect(result).toMatchObject({
      memberVote: {
        requestedUsd: 85000,
        yes: 19,
        no: 15,
        abstain: 4,
        outcome: 'no-funds-left',
      },
      summary: { text: 'Build an API for on-chain challenges.' },
      sourceUrl: source,
    });
  });

  test('gives what a contributor agreement paid, in its own currency', async () => {
    const source = `https://cexplorer.io/tx/${'a'.repeat(64)}`;
    const agreement = {
      summary: 'Operations work for stake pools.',
      currency: 'USDM',
      total: 36000,
      payments: [
        { amount: 18000.1, paidOn: '2026-10-27' },
        { amount: 0.2, paidOn: '2026-09-09' },
      ],
      source: { url: source },
    };
    const { result } = await get({ upstreamText: undefined, agreement });
    expect(result).toMatchObject({
      agreement: {
        currency: 'USDM',
        agreed: 36000,
        paid: 18000.3,
        payments: 2,
        lastPaidOn: '2026-10-27',
      },
      summary: { text: agreement.summary },
      sourceUrl: source,
    });
    const open = await get({ agreement: { ...agreement, total: null } });
    expect(open.result?.agreement).not.toHaveProperty('agreed');
  });

  test('takes the ID as a page address writes it', async () => {
    const { result } = await run(
      'get_budget_proposal',
      { id: record.id.replace('#', '%23') },
      {
        ...proposalRoutes(),
        [`actions-proposals/records/${record.id}`]: recorded.record,
      },
    );
    expect(result).toMatchObject({ id: record.id });
  });

  test('tells an unknown proposal, an old GovTool number and an outage apart', async () => {
    const answer = (id: string, code: 'not_found' | 'unavailable') =>
      run(
        'get_budget_proposal',
        { id },
        { [`actions-proposals/records/${id}`]: new ToolError(code) },
      );
    expect((await answer('nope', 'not_found')).outcome).toEqual({
      status: 'not_found',
    });
    expect((await answer('100', 'not_found')).outcome).toMatchObject({
      error: {
        code: 'invalid_input',
        message: expect.stringContaining('GovTool'),
      },
    });
    expect((await answer('100', 'unavailable')).outcome).toMatchObject({
      error: { code: 'unavailable' },
    });
  });

  test('two polls and the longest texts still fit', async () => {
    const { result } = await get(
      {
        title: long,
        vendor: { value: long },
        action: { ...record.action, title: long },
        poll: { proposalId: '42' },
        upstreamText: { ...record.upstreamText, summary: long.repeat(9) },
      },
      { [govtoolRoute]: { ...govtoolTally, state: 'final' } },
    );
    expect(result).toMatchObject({
      polls: [{ source: 'ekklesia_ballot' }, { source: 'govtool_poll' }],
      summary: { cut: true },
    });
  });
});
