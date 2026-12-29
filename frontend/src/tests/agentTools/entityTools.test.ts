import { describe, expect, test } from 'vitest';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
import { entityProfileFromBody, hasOwnFigures } from '@/lib/entityProfile';
// Recorded on 26 December 2026, from api.1694.io; the record and the entity of
// a group from preview-api.1694.io. Logos were cut.
import recorded from './fixtures/entityResponses.json';
import { run, siteUrl } from './runRecorded';

const page = `${siteUrl}/cardano-treasury-funded-entities`;
const { entity, foundation } = recorded;
const catalystRoute = 'entities/txpipe/catalyst-proposals';
const routes = {
  'entities/txpipe': entity,
  // The same rows as in the profile: the API builds both with one function.
  'entities/txpipe/governance-actions': entity.governanceActions,
  'entities/txpipe/proposals': entity.proposals,
  'entities/txpipe/record': recorded.record,
  [catalystRoute]: recorded.catalyst,
};
const get = (input: Record<string, unknown> = {}, answers = {}) =>
  run('get_entity', { entity: 'txpipe', ...input }, { ...routes, ...answers });
const paidInUsdm = {
  kind: 'amount',
  currency: 'USDM',
  amount: '791390.75',
  source: { kind: 'reported', reports: [], readAt: '2026-12-28' },
  excludesShared: 1,
};
const awardedTotals = {
  totals: [
    { ticker: 'ADA', amount: '4500000000.123456' },
    { ticker: 'USD', amount: '184000000.25' },
    { ticker: 'USDM', amount: '791390.75' },
  ],
  missing: ['unpublished', 'catalyst'],
};
const size = (result: unknown) => JSON.stringify(result).length;
const long = '"\\\n\u0001'.repeat(100);

const ada = (lovelace: string) => String(Number(lovelace) / 1_000_000);

describe('list_entities', () => {
  const list = (input = {}, answer: unknown = recorded.list) =>
    run('list_entities', input, { entities: answer });

  test('gives six entities with the amounts of the page', async () => {
    const { result, requests } = await list();
    expect(result).toMatchObject({
      url: page,
      total: 128,
      page: 1,
      pages: 22,
      entities: recorded.list.data.slice(0, 6).map((row) => ({
        entity: row.slug,
        name: row.name,
        kind: row.kind,
        governanceActions: row.governanceActionsCount,
        budgetProposals: row.offChainProposalsCount,
        awarded: { amountAda: ada(row.awarded.amount ?? '') },
      })),
    });
    expect(requests).toEqual([
      { path: 'entities', query: expect.objectContaining({ page: 1 }) },
    ]);
  });

  test('takes the rest of an API page before the next one', async () => {
    const last = await list({ page: 4 });
    expect(last.requests[0].query).toMatchObject({ page: 1 });
    expect(last.result).toMatchObject({
      entities: recorded.list.data
        .slice(18, 24)
        .map(({ slug }) => ({ entity: slug })),
    });
    const next = await list({ page: 5 });
    expect(next.requests[0].query).toMatchObject({ page: 2 });
    expect(next.result).toMatchObject({ url: `${page}?page=2` });
  });

  test('passes filters on, and links to the page with the same ones', async () => {
    const { result, requests } = await list({
      query: 'labs',
      kind: 'company',
      sort: 'budget_proposals',
    });
    expect(requests[0].query).toEqual({
      q: 'labs',
      kind: 'company',
      sort: 'proposals',
      page: 1,
    });
    expect(result).toMatchObject({
      url: `${page}?q=labs&kind=company&sort=proposals`,
    });
  });

  test('says why an amount is not known, never zero', async () => {
    const rows = [
      { kind: 'not published' },
      { kind: 'not attributable', reason: 'mixed-currencies' },
      { kind: 'on group page', groups: ['intersect'] },
      {
        kind: 'zero',
        amount: '0',
        source: { kind: 'on chain', readAt: '2026-11-19' },
      },
      { kind: 'not attributable', reason: 'shared-project' },
    ].map((awarded) => ({ ...recorded.list.data[0], awarded }));
    const { result } = await list({}, { ...recorded.list, data: rows });
    expect(result?.entities).toMatchObject([
      { awarded: { unknown: 'not_published' } },
      { awarded: { unknown: 'mixed_currencies' } },
      { awarded: { unknown: 'on_group_page' } },
      { awarded: { amountAda: '0' } },
      { awarded: { unknown: 'shared_project' } },
    ]);
    expect(JSON.stringify(result).match(/amountAda/g)).toHaveLength(1);
  });

  test('gives what USDM agreements paid beside the ada', async () => {
    const [first, ...others] = recorded.list.data;
    const { result } = await list(
      {},
      { ...recorded.list, data: [{ ...first, paidInUsdm }, ...others] },
    );
    expect(result?.entities[0].paidUsdm).toBe('791390.75');
    expect(result?.entities[1]).not.toHaveProperty('paidUsdm');
  });

  test('gives every program together, and says when some awards are not counted', async () => {
    const [first, second, ...others] = recorded.list.data;
    const { result } = await list(
      {},
      {
        ...recorded.list,
        data: [
          { ...first, awardedTotals },
          { ...second, awardedTotals: { totals: [] } },
          ...others,
        ],
      },
    );
    expect(result?.entities[0]).toMatchObject({
      allPrograms: {
        amountAda: '4500000000.123456',
        amountUsd: '184000000.25',
        amountUsdm: '791390.75',
      },
      incomplete: true,
    });
    expect(result?.entities[0]).not.toHaveProperty('awarded');
    // Nothing to add up, and an API older than the totals: the entity's own figure.
    for (const row of [result?.entities[1], result?.entities[2]]) {
      expect(row?.awarded).toHaveProperty('amountAda');
      expect(row).not.toHaveProperty('allPrograms');
      expect(row).not.toHaveProperty('incomplete');
    }
  });

  test('fits six long names', async () => {
    const data = recorded.list.data.map((row) => ({
      ...row,
      name: long,
      slug: 'a'.repeat(23),
      awarded: {
        kind: 'amount',
        amount: '4500000000000001',
        source: { kind: 'on chain', readAt: '2026-11-19' },
        excludesShared: 3,
      },
      paidInUsdm,
      awardedTotals,
    }));
    const { outcome, result } = await list({}, { ...recorded.list, data });
    expect(outcome.status).toBe('ok');
    expect(size(result)).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
  });

  test('a failed read is an error, not an empty list', async () => {
    const { outcome } = await run('list_entities', {});
    expect(outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });
});

describe('get_entity', () => {
  test.each([
    ['txpipe', entity],
    ['cardano-foundation', foundation],
    ['hlabs', recorded.reported],
    ['zkfold', recorded.paid],
  ])('gives the amounts the page of %s shows', async (slug, profile) => {
    // What the page itself reads from the same answer.
    const shown = entityProfileFromBody({
      ...profile,
      identity: { ...profile.identity, logo: null },
    });
    if (shown.status !== 'found' || !hasOwnFigures(shown.value))
      throw new Error('The page cannot read this answer');
    const { funds } = shown.value;
    const { result } = await run(
      'get_entity',
      { entity: slug },
      { [`entities/${slug}`]: profile },
    );
    for (const name of ['awarded', 'distributed', 'returned'] as const) {
      const figure = funds[name];
      const given = result?.[name] as { amountAda?: string; unknown?: string };
      if ('amount' in figure) expect(given.amountAda).toBe(ada(figure.amount));
      else {
        expect(given.amountAda).toBeUndefined();
        expect(given.unknown).toBeTruthy();
      }
    }
  });

  test('describes an entity, with ada and USD from Catalyst apart', async () => {
    const { result } = await get();
    expect(result).toMatchObject({
      url: `${page}/txpipe`,
      entity: 'txpipe',
      name: 'TxPipe',
      kind: 'company',
      website: 'https://txpipe.io',
      awarded: {
        amountAda: '4509792',
        source: 'on_chain',
        readAt: '2026-12-26',
      },
      distributed: { unknown: 'not_published' },
      returned: { unknown: 'returned_for_the_whole_round' },
      governanceActionsTotal: 8,
      budgetProposalsTotal: 9,
      catalyst: {
        proposals: 33,
        funded: 30,
        awardedAda: '4986743',
        awardedUsd: 120320,
      },
      stale: true,
      description: { cut: false },
    });
    expect(size(result)).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
  });

  test('names its DRep and the shared actions the amount leaves out', async () => {
    const { result } = await run(
      'get_entity',
      { entity: 'cardano-foundation' },
      { 'entities/cardano-foundation': foundation },
    );
    expect(result).toMatchObject({
      drepIds: [foundation.alsoOn1694.dreps[0].id],
      awarded: { leavesOutActions: 1 },
      unavailable: ['catalyst'],
    });
    expect(result).not.toHaveProperty('catalyst');
  });

  test('does not ask Catalyst about an entity it does not know', async () => {
    const { result, requests } = await get(
      {},
      { 'entities/txpipe': { ...entity, catalystGroup: null } },
    );
    expect(result?.catalyst).toBeNull();
    expect(requests).toHaveLength(1);
  });

  test('asks Catalyst about an entity without a group that has proposals', async () => {
    const { requests } = await get(
      {},
      {
        'entities/txpipe': {
          ...entity,
          catalystGroup: null,
          hasCatalystProposals: true,
        },
      },
    );
    expect(requests).toHaveLength(2);
  });

  test('says how many shared projects the amount leaves out', async () => {
    const { result } = await get(
      {},
      {
        'entities/txpipe': {
          ...entity,
          funds: { ...entity.funds, sharedProjects: [{ id: 'p1' }] },
        },
      },
    );
    expect(result?.distributed).toMatchObject({ leavesOutProjects: 1 });
    expect(result?.awarded).not.toHaveProperty('leavesOutProjects');
    expect(result).not.toHaveProperty('sharedProjects');
  });

  test('gives what USDM agreements paid with its currency, apart from ada', async () => {
    const paid = (over: object) => ({
      'entities/txpipe': {
        ...entity,
        funds: { ...entity.funds, paidInUsdm, ...over },
      },
    });
    const amount = {
      currency: 'USDM',
      amount: '791390.75',
      source: 'reported',
      readAt: '2026-12-28',
      leavesOutAgreements: 1,
    };
    const both = await get({}, paid({}));
    expect(both.result?.paidInUsdm).toEqual(amount);
    expect(both.result?.awarded).toHaveProperty('amountAda');

    const only = await get({}, paid({ onlyUsdm: true }));
    expect(only.result?.paidInUsdm).toEqual(amount);
    expect(only.result).not.toHaveProperty('awarded');
    expect(only.result).not.toHaveProperty('distributed');

    const shared = await get(
      {},
      paid({
        paidInUsdm: {
          kind: 'not attributable',
          reason: 'shared-between-entities',
        },
      }),
    );
    expect(shared.result?.paidInUsdm).toEqual({
      currency: 'USDM',
      unknown: 'shared_between_entities',
    });
  });

  test('milestones take the place of an amount, beside the tokens paid', async () => {
    const milestones = {
      kind: 'milestones',
      completed: 2,
      total: 5,
      excludesShared: 1,
      tokens: [{ ticker: 'USDCx', amount: '10.5' }],
    };
    const { result } = await get(
      {},
      {
        'entities/txpipe': {
          ...entity,
          funds: { ...entity.funds, distributed: milestones },
        },
      },
    );
    expect(result?.distributed).toEqual({
      milestones: { completed: 2, total: 5 },
      tokens: [{ ticker: 'USDCx', amount: '10.5' }],
      leavesOutActions: 1,
    });
  });

  test.each([
    'overview',
    'governance_actions',
    'budget_proposals',
    'catalyst_proposals',
    'record',
  ])('the old address of a merged entity leads to its %s', async (section) => {
    const { result, requests } = await get(
      { entity: 'old-name', section },
      { 'entities/old-name': { slug: 'txpipe', redirected: true } },
    );
    expect(result).toMatchObject({ entity: 'txpipe', name: 'TxPipe' });
    expect(result?.url).toContain('/txpipe');
    expect(
      requests.filter(({ path }) => path.startsWith('entities/old-name')),
    ).toHaveLength(1);
  });

  test('an entity that is a group points to it for amounts and proposals', async () => {
    const answers = { 'entities/intersect': recorded.groupEntity };
    const overview = await run('get_entity', { entity: 'intersect' }, answers);
    expect(overview.result).toMatchObject({ groups: ['intersect'] });
    expect(overview.result).not.toHaveProperty('awarded');
    expect(overview.result).not.toHaveProperty('budgetProposalsTotal');
    const proposals = await run(
      'get_entity',
      { entity: 'intersect', section: 'budget_proposals' },
      answers,
    );
    expect(proposals.outcome).toMatchObject({
      status: 'error',
      error: {
        code: 'invalid_input',
        message: expect.stringContaining('group intersect'),
      },
    });
  });

  test('pages through its governance actions', async () => {
    const { result, requests } = await get({
      section: 'governance_actions',
      page: 2,
    });
    expect(requests[1].query).toEqual({ page: 2, pageSize: 4 });
    expect(result).toMatchObject({ total: 8, page: 2, pages: 2 });
    expect(result?.governanceActions).toMatchObject(
      entity.governanceActions.data.map(({ id, title }) => ({
        id,
        title,
        type: 'treasury-withdrawal',
        status: 'enacted',
        role: 'recipient',
      })),
    );
  });

  test('gives budget proposals with their round and step', async () => {
    const { result } = await get({ section: 'budget_proposals' });
    expect(result).toMatchObject({ total: 9, pages: 3 });
    expect(result?.budgetProposals).toMatchObject([
      {
        id: '69fd1b97e1ab5d003a0cab6f',
        group: 'intersect',
        round: 'cardano-budget-2026',
      },
      { round: '2025-cardano-budget' },
      { round: '2025-cardano-budget' },
    ]);
  });

  test('gives Catalyst proposals, an award only when funded', async () => {
    const { proposals } = recorded.catalyst;
    const { result } = await get({ section: 'catalyst_proposals', page: 2 });
    expect(result).toMatchObject({ total: 33, page: 2, pages: 7 });
    expect(result?.catalystProposals).toHaveLength(5);
    const lost = proposals.findIndex((row) => row.fundingStatus !== 'funded');
    const found = await get({
      section: 'catalyst_proposals',
      page: Math.floor(lost / 5) + 1,
    });
    const row = (found.result?.catalystProposals as object[])[lost % 5];
    expect(row).toMatchObject({ status: proposals[lost].fundingStatus });
    expect(JSON.stringify(row)).toMatch(/requested(Ada|Usd)/);
    expect(JSON.stringify(row)).not.toMatch(/awarded(Ada|Usd)/);
  });

  test('gives a USDM amount under its own name', async () => {
    const answers = {
      'entities/txpipe/catalyst-proposals': {
        ...recorded.catalyst,
        summary: {
          ...recorded.catalyst.summary,
          funding: [{ currency: 'USDM', awarded: 9000, received: 3000 }],
        },
        proposals: [
          {
            ...recorded.catalyst.proposals[0],
            fundingStatus: 'pending',
            currency: 'USDM',
            amount: 7500,
          },
        ],
      },
    };
    const overview = await get({}, answers);
    expect(overview.result?.catalyst).toMatchObject({
      awardedUsdm: 9000,
      receivedUsdm: 3000,
    });
    const { result } = await get({ section: 'catalyst_proposals' }, answers);
    const [row] = result?.catalystProposals as object[];
    expect(row).toMatchObject({ requestedUsdm: 7500 });
    expect(JSON.stringify(row)).not.toMatch(/(Ada|Usd)"/);
  });

  test('says when the Catalyst proposals were read', async () => {
    const { result } = await get({ section: 'catalyst_proposals' });
    expect(result?.readAt).toBe(recorded.catalyst.readAt.slice(0, 10));
  });

  test('leaves out a website too long for the result', async () => {
    const withWebsite = (value: string) => ({
      'entities/txpipe': {
        ...entity,
        identity: { ...entity.identity, links: [{ kind: 'website', value }] },
      },
    });
    // The longest address an entity can give itself.
    const long = await get(
      {},
      withWebsite(`https://txpipe.io/${'a'.repeat(2030)}`),
    );
    expect(long.outcome.status).toBe('ok');
    expect(long.result).not.toHaveProperty('website');
    const fits = `https://txpipe.io/${'a'.repeat(100)}`;
    expect((await get({}, withWebsite(fits))).result?.website).toBe(fits);
  });

  test('a failed Catalyst read is named, or fails the call for its section', async () => {
    const down = { [catalystRoute]: new ToolError('unavailable') };
    const overview = await get({}, down);
    expect(overview.result).toMatchObject({ unavailable: ['catalyst'] });
    expect(overview.result).not.toHaveProperty('catalyst');
    const section = await get({ section: 'catalyst_proposals' }, down);
    expect(section.outcome.status).toBe('error');
  });

  test('tells an entity it does not know from an outage', async () => {
    const missing = await get(
      {},
      { 'entities/txpipe': new ToolError('not_found') },
    );
    expect(missing.outcome).toEqual({ status: 'not_found' });
    const down = await get(
      { section: 'record' },
      { 'entities/txpipe/record': new ToolError('unavailable') },
    );
    expect(down.outcome).toMatchObject({ error: { code: 'unavailable' } });
  });

  test('the record leaves out claims, managers, wallets and unknown changes', async () => {
    const row = { recordedAt: '2026-12-21T16:51:18Z', author: 'Lido Nation' };
    const hidden = [
      { key: 'claim_approved', params: {} },
      { key: 'second_manager_approved', params: {} },
      { key: 'manager_removed', params: {} },
      { key: 'manager_stopped', params: {} },
      { key: 'last_manager_stopped', params: {} },
      { key: 'last_manager_removed', params: {} },
      { key: 'link_revoked', params: { address: 'stake1secret', reason: 'x' } },
      {
        key: 'plutus_link_published',
        params: { address: 'addr1secret', action: 'x' },
      },
      { change: 'Dispute opened' },
      { change: 'Something new' },
    ];
    const shown = [
      { key: 'name_changed', params: { old: 'Pipe', new: 'TxPipe' } },
      {
        key: 'action_untied',
        params: { title: 'Pallas', reason: 'a dispute' },
      },
      { change: 'Built from the public record' },
    ];
    const { result } = await get(
      { section: 'record' },
      {
        'entities/txpipe/record': {
          data: [...hidden, ...shown].map((one) => ({ ...row, ...one })),
          totalItems: 13,
        },
      },
    );
    expect(result?.url).toBe(`${page}/txpipe/record`);
    expect(result?.record).toEqual([
      {
        date: '2026-12-21',
        change: 'Name changed',
        detail: 'TxPipe',
        by: 'Lido Nation',
      },
      {
        date: '2026-12-21',
        change: 'Governance action tie removed',
        detail: 'Pallas',
        by: 'Lido Nation',
      },
      {
        date: '2026-12-21',
        change: 'Built from the public record',
        by: 'Lido Nation',
      },
    ]);
  });

  test('gives the recorded record', async () => {
    const { result } = await get({ section: 'record' });
    expect(result).toMatchObject({
      total: 1,
      record: [{ date: '2026-12-21', change: 'Built from the public record' }],
    });
  });

  test('no claim, manager, wallet or dispute passes', async () => {
    const claimed = {
      ...entity,
      identity: {
        ...entity.identity,
        status: { value: 'claimed_wallet_linked' },
      },
      linkedWallets: [{ stakeAddress: 'stake1secret' }],
      managers: [{ name: 'A manager' }],
      disputes: [{ reason: 'A dispute' }],
    };
    for (const section of [
      'overview',
      'governance_actions',
      'budget_proposals',
      'catalyst_proposals',
      'record',
    ]) {
      const { result } = await get({ section }, { 'entities/txpipe': claimed });
      expect(JSON.stringify(result)).not.toMatch(
        /claim|manager|dispute|wallet|stake1/i,
      );
    }
  });

  test('fits the longest texts in every section', async () => {
    const stretch = <Row extends object>(rows: Row[], count: number) =>
      Array.from({ length: count }, (_, i) => ({
        ...rows[i % rows.length],
        title: long,
      }));
    const answers = {
      'entities/txpipe': {
        ...foundation,
        slug: 'txpipe',
        identity: {
          ...foundation.identity,
          name: { value: long },
          description: { value: long.repeat(10) },
        },
      },
      'entities/txpipe/governance-actions': {
        data: stretch(entity.governanceActions.data, 4),
        totalItems: 4000,
      },
      'entities/txpipe/proposals': {
        data: stretch(entity.proposals.data, 4),
        totalItems: 4000,
      },
      'entities/txpipe/record': {
        data: Array.from({ length: 8 }, () => ({
          recordedAt: '2026-12-21T16:51:18Z',
          author: 'Public record',
          key: 'action_untied',
          params: { title: long, reason: long },
        })),
        totalItems: 4000,
      },
      [catalystRoute]: {
        ...recorded.catalyst,
        proposals: stretch(recorded.catalyst.proposals, 40),
      },
    };
    for (const section of [
      'overview',
      'governance_actions',
      'budget_proposals',
      'catalyst_proposals',
      'record',
    ]) {
      const { outcome, result } = await get({ section }, answers);
      expect(outcome.status, section).toBe('ok');
      expect(size(result)).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
    }
  });
});
