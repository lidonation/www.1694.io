import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import { canonicalActionId } from 'src/governance/action-id';
import { VoterService } from './voter.service';
import type { DrepVote } from './drep-gateway-reads';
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
  votes = {},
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
  };
  const gateway = {
    snapshot: vi.fn().mockResolvedValue({
      actions,
      byRef: new Map(actions.map((a) => [`${a.tx_hash}#${a.cert_index}`, a])),
      updatedAt: '2026-02-06T00:00:20.000Z',
      epoch: 20,
    }),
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
    votes: vi.fn((id: string) =>
      votes[id]
        ? Promise.resolve(votes[id])
        : Promise.reject(new GatewayGovernanceUnavailable('votes', 503)),
    ),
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
    const { service, query, aggregates, dreps, chain } = fixture({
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
    expect(dreps.votes).not.toHaveBeenCalled();
    expect(
      chain.readGatewayGovernance.mock.calls.filter(([route]) =>
        route.endsWith('/drep-votes'),
      ),
    ).toEqual([['stake/stake_test1x/drep-votes', { page: 1, limit: 100 }]]);
  });

  it('counts every action a period of automatic abstention covered', async () => {
    const { service, dreps } = fixture({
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
    expect(dreps.votes).not.toHaveBeenCalled();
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

  it('serves a DRep directly with no delegation periods and paginates', async () => {
    const { service, aggregates } = fixture({
      votes: {
        [drep('a')]: [
          vote(drep('a'), 'a', 200, 'yes'),
          vote(drep('a'), 'b', 300, 'no'),
        ],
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
    });
    expect(
      result.data.map((row) => [row.gov_action_proposal_id, row.vote]),
    ).toEqual([['gov_action1a', 'Yes']]);
    expect(aggregates.load).not.toHaveBeenCalled();
  });

  it('narrows rows to the filtered DRep', async () => {
    const { service } = fixture({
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
  });

  it('reports a ledger-confirmed absence of delegation as never delegated', async () => {
    const { service, dreps } = fixture();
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
    expect(dreps.votes).not.toHaveBeenCalled();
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
      votes: { [drep('a')]: [vote(drep('a'), 'a', 200, 'yes')] },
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
