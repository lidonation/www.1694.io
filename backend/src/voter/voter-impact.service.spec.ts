import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { HttpException } from '@nestjs/common';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import { canonicalActionId } from 'src/governance/action-id';
import { VoterService } from './voter.service';
import type { DrepVote } from './drep-gateway-reads';
import { directImpactOrder } from './direct-impact-votes';
import { voterGovActionsQuerySchema } from './voter.schemas';

const tallies = vi.hoisted(() => ({
  loadGovernanceTallies: vi.fn(),
}));
vi.mock('src/governance/governance-tally-source', () => tallies);

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const at = (slot: number) =>
  new Date(Date.UTC(2026, 0, 1) + slot * 1000).toISOString();

function action(
  c: string,
  overrides: Partial<GatewayAction> = {},
): GatewayAction {
  return {
    id: `gov_action1${c}`,
    tx_hash: hash(c),
    cert_index: 0,
    governance_type: 'info_action',
    status: 'voting_open',
    deposit: '1',
    return_address: null,
    submitted_epoch: 1,
    submitted_at: null,
    expiration: 25,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: `https://example.org/${c}.json`,
    anchor_hash: hash('f'),
    ...overrides,
  };
}
function vote(
  voter: string,
  target: string,
  slot: number,
  choice: DrepVote['vote'],
): DrepVote {
  return {
    action: `${hash(target)}#0`,
    drep_id: voter,
    chain_id: drepIdAliasKey(voter).slice(4),
    tx_hash: hash(String(slot)),
    index: 0,
    slot: String(slot),
    epoch: Math.floor(slot / 100),
    timestamp: at(slot),
    vote: choice,
  };
}
/** A DRep's latest cast vote as its gateway voting record lists it. */
const recordVote = (
  target: string,
  slot: number,
  choice: DrepVote['vote'],
) => ({
  id: canonicalActionId(`${hash(target)}#0`),
  tx_hash: hash(target),
  cert_index: 0,
  vote: choice,
  vote_tx_hash: hash(String(slot)),
  vote_time: at(slot),
  vote_epoch: Math.floor(slot / 100),
  anchor_url: null,
  anchor_hash: null,
  governance_type: 'info_action',
  status: 'voting_open',
  expiration_epoch: 25,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  title: null,
  abstract: null,
  proposal_rationale: null,
  proposal_anchor_hash: null,
});
const stakeEvent = (v: DrepVote) => ({
  tx_hash: v.tx_hash,
  cert_index: v.index,
  slot: Number(v.slot),
  epoch: v.epoch,
  block_time: v.timestamp,
  vote: v.vote,
});
const stakeVote = (v: DrepVote, previous?: DrepVote) => ({
  ...stakeEvent(v),
  drep_id: v.drep_id,
  proposal_id: canonicalActionId(v.action),
  replaced_vote: previous ? stakeEvent(previous) : null,
});
const delegation = (to: string, tx: string, slot: number) => ({
  kind: 'drep',
  delegated_to: to,
  tx_hash: hash(tx),
  epoch: Math.floor(slot / 100),
  slot,
  at: at(slot),
});

function fixture({
  target = null,
  delegations = [] as unknown[],
  record = {},
  matched = [] as ReturnType<typeof stakeVote>[],
  failedVoteRead = false,
  actions = [action('a'), action('b')],
} = {}) {
  const query = vi.fn();
  const chain = {
    getStakeAddressInfo: vi
      .fn()
      .mockResolvedValue({ drep_id: target, controlled_amount: '0' }),
    readGatewayGovernance: vi.fn(
      (route: string, query?: { page?: number; limit: number }) => {
        const tip = {
          source: 'dbsync',
          epoch: 20,
          block_height: 1,
          slot: 1,
          updated_at: '2026-02-06T00:00:20Z',
        };
        if (route.endsWith('/delegations'))
          return Promise.resolve({
            ...tip,
            data: delegations,
            next_cursor: null,
          });
        if (route.endsWith('/drep-votes') && query?.page && !failedVoteRead) {
          const { page, limit } = query;
          return Promise.resolve({
            ...tip,
            data: matched.slice((page - 1) * limit, page * limit),
            pagination: {
              page,
              limit,
              total: matched.length,
              total_pages: Math.ceil(matched.length / limit),
            },
          });
        }
        return Promise.reject(new GatewayGovernanceUnavailable(route, 503));
      },
    ),
    // A DRep's voting record, filtered by choice and paged by offset.
    getGatewayDrepVotingData: vi.fn(
      (_route: string, query: string, id: string) => {
        if (!record[id])
          return Promise.reject(
            new HttpException('Gateway voting data is unavailable', 503, {
              cause: new GatewayGovernanceUnavailable(
                'drep-voting-record',
                404,
              ),
            }),
          );
        const q = new URLSearchParams(query);
        const rows = record[id]
          .filter((row) => row.vote === q.get('vote'))
          .sort(directImpactOrder);
        const offset = Number(q.get('offset'));
        return Promise.resolve({
          located_page: null,
          total_items: rows.length,
          totals: null,
          registration_epoch: 1,
          rows: rows.slice(offset, offset + Number(q.get('limit'))),
          epoch: 20,
          updated_at: '2026-02-06T00:00:20Z',
        });
      },
    ),
  };
  const point = { updatedAt: '2026-02-06T00:00:20.000Z', epoch: 20 };
  const byRef = new Map(
    actions.map((a) => [`${a.tx_hash}#${a.cert_index}`, a]),
  );
  const gateway = {
    byIds: vi.fn((refs: readonly string[]) =>
      Promise.resolve(
        new Map([...byRef].filter(([ref]) => refs.includes(ref))),
      ),
    ),
    point: vi.fn().mockResolvedValue(point),
    listActions: vi.fn().mockResolvedValue({ actions, ...point }),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: {
          body: { title: `Title ${a.id}`, abstract: 'A', rationale: 'R' },
        },
      }),
    ),
  };
  const dreps = {
    names: vi.fn((ids: string[]) =>
      Promise.resolve(
        new Map(ids.map((id) => [id, id === drep('a') ? 'Alice' : null])),
      ),
    ),
  };
  const aggregates = {
    load: vi.fn().mockResolvedValue({
      byType: [],
      treasury: null,
      reason: 'treasury_amounts_unavailable',
    }),
  };
  const service = new VoterService(
    { query } as never,
    chain as never,
    gateway as never,
    dreps as never,
    aggregates as never,
  );
  return { service, query, chain, gateway, dreps, aggregates };
}

beforeEach(() => {
  tallies.loadGovernanceTallies.mockReset();
  tallies.loadGovernanceTallies.mockResolvedValue(new Map());
});

describe('impact API from the Cardano gateway', () => {
  it('matches the latest vote of each delegated DRep inside its certified period', async () => {
    const { service, query, aggregates, chain } = fixture({
      target: drep('b'),
      delegations: [
        delegation(drep('a'), '1', 100),
        delegation(drep('b'), '2', 400),
      ],
      matched: [
        stakeVote(
          vote(drep('b'), 'a', 600, 'abstain'),
          vote(drep('b'), 'a', 500, 'no'),
        ),
        stakeVote(vote(drep('a'), 'a', 200, 'yes')),
      ],
    });
    const result = await service.getGovActions('stake_test1x', 1, 10);
    expect(
      result.data.map((row) => [row.drep_id, row.vote, row.epoch_no]),
    ).toEqual([
      [drep('b'), 'Abstain', 6],
      [drep('a'), 'Yes', 2],
    ]);
    expect(result).toMatchObject({
      totalItems: 2,
      totalPages: 1,
      history: {
        coverage: 'observed',
        state: 'delegated',
        reason: 'deregistrations_unavailable',
      },
      summary: {
        actions: 1,
        dreps: 2,
      },
      updatedAt: '2026-02-06T00:00:20.000Z',
      epoch: 20,
      chainEpoch: 20,
    });
    expect(
      [...result.summary.byDrep].sort(
        (x, y) => x.actions - y.actions || (x.drep_name ? -1 : 1),
      ),
    ).toEqual([
      { drep_id: drep('a'), drep_name: 'Alice', actions: 1, is_current: false },
      { drep_id: drep('b'), drep_name: null, actions: 1, is_current: true },
    ]);
    expect(
      result.periods.map((p) => [p.drep_id, p.drep_name, p.is_current]),
    ).toEqual([
      [drep('a'), 'Alice', false],
      [drep('b'), null, true],
    ]);
    expect(result.data[0]).toMatchObject({
      gov_action_proposal_id: 'gov_action1a',
      proposal_tx_hash: hash('a'),
      gov_action_proposal_index: 0,
      time_voted: at(600),
      vote_tx_hash: hash('600'),
      url: 'https://example.org/a.json',
      proposal: {
        title: 'Title gov_action1a',
        abstract: 'A',
        type: 'info_action',
      },
      delegation_period: { drep_id: drep('b'), is_current: true },
    });
    expect(aggregates.load).toHaveBeenCalledWith(
      expect.objectContaining({
        current: expect.objectContaining({ drep_id: drep('b') }),
        votes: null,
      }),
    );
    expect(query).not.toHaveBeenCalled();
    expect(chain.getGatewayDrepVotingData).not.toHaveBeenCalled();
    expect(
      chain.readGatewayGovernance.mock.calls.filter(([route]) =>
        route.endsWith('/drep-votes'),
      ),
    ).toEqual([['stake/stake_test1x/drep-votes', { page: 1, limit: 100 }]]);
  });

  it('counts every action a period of automatic abstention covered', async () => {
    const { service, chain, gateway } = fixture({
      target: 'drep_always_abstain',
      delegations: [delegation('drep_always_abstain', '1', 200)],
      actions: [
        action('a', { ratified_epoch: 5 }),
        action('b'),
        action('c', { dropped_epoch: 1 }),
        action('d', { governance_type: 'no_confidence', expired_epoch: 7 }),
      ],
    });
    const result = await service.getGovActions('stake_test1x', 1, 10);
    expect(
      result.data.map((row) => [row.gov_action_proposal_id, row.vote]),
    ).toEqual([
      ['gov_action1b', 'counted_abstain'],
      ['gov_action1d', 'counted_abstain'],
      ['gov_action1a', 'counted_abstain'],
    ]);
    expect(result.data.map((row) => row.counted_epoch)).toEqual([20, 7, 5]);
    expect(result.summary.byAutomatic).toEqual([
      { kind: 'always_abstain', actions: 3, is_current: true },
    ]);
    expect(chain.getGatewayDrepVotingData).not.toHaveBeenCalled();
    expect(gateway.listActions).toHaveBeenCalledExactlyOnceWith();
    expect(gateway.byIds).not.toHaveBeenCalled();
  });

  it('merges automatic rows before paging and counting across gateway pages', async () => {
    const actions = Array.from({ length: 102 }, (_, i) =>
      action(i.toString(16).padStart(2, '0')),
    );
    // Only the last action falls in the period of automatic abstention.
    actions.at(-1).ratified_epoch = 2;
    const { service, chain } = fixture({
      target: drep('a'),
      delegations: [
        delegation('drep_always_abstain', '1', 100),
        delegation(drep('a'), '2', 300),
      ],
      actions,
      matched: actions
        .slice(0, 101)
        .map((_, i) =>
          stakeVote(
            vote(drep('a'), i.toString(16).padStart(2, '0'), 600 - i, 'yes'),
          ),
        ),
    });
    const result = await service.getGovActions('stake_test1x', 102, 1);
    expect(result).toMatchObject({
      data: [{ row_kind: 'counted', vote: 'counted_abstain' }],
      totalItems: 102,
      totalPages: 102,
      summary: { actions: 102, dreps: 1 },
    });
    expect(
      chain.readGatewayGovernance.mock.calls.filter(([route]) =>
        route.endsWith('/drep-votes'),
      ),
    ).toEqual([
      ['stake/stake_test1x/drep-votes', { page: 1, limit: 100 }],
      ['stake/stake_test1x/drep-votes', { page: 2, limit: 100 }],
    ]);
  });

  it('starts the automatic-period action list without waiting for the vote read', async () => {
    const { service, chain, gateway } = fixture({
      target: drep('a'),
      delegations: [
        delegation('drep_always_abstain', '1', 100),
        delegation(drep('a'), '2', 300),
      ],
      matched: [stakeVote(vote(drep('a'), 'a', 600, 'yes'))],
    });
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const read = chain.readGatewayGovernance.getMockImplementation() as (
      route: string,
      query?: { page?: number; limit: number },
    ) => Promise<unknown>;
    // The DRep votes stay unanswered until the action list has been asked for.
    chain.readGatewayGovernance.mockImplementation(((
      route: string,
      query?: { page?: number; limit: number },
    ) =>
      route.endsWith('/drep-votes')
        ? gate.then(() => read(route, query))
        : read(route, query)) as never);
    const pending = service.getGovActions('stake_test1x', 1, 10);
    await vi.waitFor(() =>
      expect(gateway.listActions).toHaveBeenCalledExactlyOnceWith(),
    );
    release();
    await expect(pending).resolves.toMatchObject({
      totalItems: 1,
      data: [{ row_kind: 'cast' }],
    });
    expect(gateway.byIds).not.toHaveBeenCalled();
  });

  it('serves a DRep directly from voting-record pages, with no delegation periods', async () => {
    const { service, aggregates, chain, gateway } = fixture({
      record: {
        [drep('a')]: [recordVote('a', 200, 'yes'), recordVote('b', 300, 'no')],
      },
    });
    const result = await service.getGovActions(drep('a'), 2, 1);
    expect(result).toMatchObject({
      periods: [],
      history: {
        coverage: 'not_applicable',
        state: 'not_applicable',
        reason: null,
      },
      aggregates: { reason: 'not_applicable' },
      totalItems: 2,
      totalPages: 2,
      currentPage: 2,
      summary: {
        actions: 2,
        dreps: 1,
        byAutomatic: [],
        byDrep: [
          {
            drep_id: drep('a'),
            drep_name: 'Alice',
            actions: 2,
            is_current: false,
          },
        ],
      },
    });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      gov_action_proposal_id: 'gov_action1a',
      vote: 'Yes',
      time_voted: at(200),
      vote_tx_hash: hash('200'),
      url: 'https://example.org/a.json',
    });
    // Only as deep as the page asked for: one cast-only read per choice.
    expect(
      chain.getGatewayDrepVotingData.mock.calls.map(([route, query, id]) => [
        route,
        query,
        id,
      ]),
    ).toEqual(
      ['yes', 'no', 'abstain'].map((vote) => [
        'drep-voting-record',
        `limit=2&offset=0&vote=${vote}`,
        drep('a'),
      ]),
    );
    expect(chain.readGatewayGovernance).not.toHaveBeenCalledWith(
      'votes',
      expect.anything(),
    );
    expect(aggregates.load).not.toHaveBeenCalled();
    // Only the page's action is read, by ID.
    expect(gateway.byIds).toHaveBeenCalledExactlyOnceWith([`${hash('a')}#0`]);
    expect(gateway.listActions).not.toHaveBeenCalled();
  });

  it('shows a direct DRep nothing under a filter naming another DRep, without reading votes', async () => {
    const { service, chain } = fixture({
      record: { [drep('a')]: [recordVote('a', 200, 'yes')] },
    });
    const result = await service.getGovActions(drep('a'), 1, 10, drep('b'));
    expect(result).toMatchObject({
      data: [],
      totalItems: 0,
      summary: { actions: 0, dreps: 0 },
    });
    expect(chain.getGatewayDrepVotingData).not.toHaveBeenCalled();
  });

  it('shows a DRep the voting record has never seen as having no votes', async () => {
    const { service } = fixture();
    const result = await service.getGovActions(drep('c'), 1, 10);
    expect(result).toMatchObject({
      data: [],
      totalItems: 0,
      totalPages: 0,
      summary: { actions: 0, dreps: 0, byDrep: [] },
    });
  });

  it('answers 503 rather than an empty list when the voting record cannot be read', async () => {
    const { service, chain } = fixture();
    chain.getGatewayDrepVotingData.mockRejectedValue(
      new HttpException('Gateway voting data is unavailable', 503, {
        cause: new GatewayGovernanceUnavailable('drep-voting-record', 503),
      }),
    );
    await expect(service.getGovActions(drep('a'), 1, 10)).rejects.toMatchObject(
      {
        status: 503,
        message:
          'Voter impact is unavailable: the Cardano gateway could not answer.',
      },
    );
  });

  it('keeps a direct vote on an action the action list does not have yet', async () => {
    const { service, gateway } = fixture({
      record: { [drep('a')]: [recordVote('c', 200, 'abstain')] },
    });
    const result = await service.getGovActions(drep('a'), 1, 10);
    expect(result.totalItems).toBe(1);
    expect(result.data[0]).toMatchObject({
      gov_action_proposal_id: canonicalActionId(`${hash('c')}#0`),
      vote: 'Abstain',
      url: null,
    });
    expect(gateway.anchor).not.toHaveBeenCalled();
  });

  it('titles a direct vote on an unlisted action from the voting record', async () => {
    const { service } = fixture({
      record: {
        [drep('a')]: [
          {
            ...recordVote('c', 200, 'abstain'),
            title: 'Fund the node',
            abstract: 'Six months of node work',
            proposal_rationale: 'It is needed',
          },
        ],
      },
    });
    const result = await service.getGovActions(drep('a'), 1, 10);
    expect(result.data[0]).toMatchObject({
      proposal: {
        title: 'Fund the node',
        abstract: 'Six months of node work',
        rationale: 'It is needed',
      },
      url: null,
    });
  });

  it('narrows rows to the filtered DRep', async () => {
    const { service, gateway } = fixture({
      target: drep('b'),
      delegations: [
        delegation(drep('a'), '1', 100),
        delegation(drep('b'), '2', 400),
      ],
      matched: [
        stakeVote(vote(drep('b'), 'b', 500, 'no')),
        stakeVote(vote(drep('a'), 'a', 200, 'yes')),
      ],
    });
    const result = await service.getGovActions(
      'stake_test1x',
      1,
      10,
      drep('a'),
    );
    expect(result.data.map((row) => row.drep_id)).toEqual([drep('a')]);
    expect(result.totalItems).toBe(1);
    expect(gateway.listActions).not.toHaveBeenCalled();
    expect(gateway.byIds).toHaveBeenCalledOnce();
  });

  it('reports a ledger-confirmed absence of delegation as never delegated', async () => {
    const { service, chain } = fixture();
    const result = await service.getGovActions('stake_test1x', 1, 10);
    expect(result).toMatchObject({
      data: [],
      totalItems: 0,
      history: {
        coverage: 'observed',
        state: 'never_delegated',
        reason: 'deregistrations_unavailable',
      },
    });
    expect(chain.getGatewayDrepVotingData).not.toHaveBeenCalled();
  });

  it('answers 503 rather than an empty list when DRep votes cannot be read', async () => {
    const { service } = fixture({
      target: drep('a'),
      delegations: [delegation(drep('a'), '1', 100)],
      failedVoteRead: true,
    });
    await expect(
      service.getGovActions('stake_test1x', 1, 10),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('answers 503 when the delegation history cannot be read', async () => {
    const { service, chain } = fixture();
    chain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable('stake', 503),
    );
    await expect(
      service.getGovActions('stake_test1x', 1, 10),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('leaves a missing action title unknown rather than failing the page', async () => {
    const { service, gateway } = fixture({
      record: { [drep('a')]: [recordVote('a', 200, 'yes')] },
    });
    gateway.anchor.mockResolvedValue({ state: null, document: null });
    const result = await service.getGovActions(drep('a'), 1, 10);
    expect(result.data[0].proposal.title).toBeNull();
  });

  it('rejects raw identities deliberately instead of selecting an unrelated delegator', async () => {
    const { service, chain } = fixture();
    await expect(service.getGovActions('deadbeef', 1, 6)).rejects.toMatchObject(
      { status: 400 },
    );
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
  });

  it('validates the controller query bounds', () => {
    expect(
      voterGovActionsQuerySchema.safeParse({ page: '1', limit: '6' }).success,
    ).toBe(true);
  });
});

it('never calls a live delegator never-delegated while certificate reads lag', async () => {
  const { service, aggregates } = fixture({ target: drep('a') });
  const result = await service.getGovActions('stake_test1x', 1, 10);
  expect(result.history.state).toBe('delegated');
  expect(aggregates.load).toHaveBeenCalledWith(
    expect.objectContaining({ coverage: 'observed' }),
  );
});
