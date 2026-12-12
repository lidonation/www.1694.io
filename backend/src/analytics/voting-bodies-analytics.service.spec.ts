import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { canonicalActionId } from '../governance/action-id';
import {
  actionRef,
  type ChainCache,
  type GatewayAction,
  type GatewayActions,
} from '../governance/gateway-actions';
import { GatewayVotes } from '../governance/gateway-votes';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';

const key = (prefix: string, header: number, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(Buffer.from([header, ...Array<number>(28).fill(fill)])),
    128,
  );
const envelope = (data: unknown, epoch = 30) => ({
  source: 'dbsync',
  epoch,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data,
  next_cursor: null,
});
const committee = (epoch?: number) => ({
  epoch,
  no_confidence: false,
  quorum: { numerator: '2', denominator: '3' },
  proposal_id: null,
  members: [
    {
      cold_id: key('cc_cold', 0x12, 1),
      cold_has_script: false,
      status: 'authorized',
      expiration_epoch: 99,
      hot_id: key('cc_hot', 0x02, 1),
      hot_has_script: false,
    },
  ],
});
function action(n: number, fields: Partial<GatewayAction>): GatewayAction {
  const tx = n.toString(16).padStart(64, '0');
  return {
    id: canonicalActionId(`${tx}#0`),
    tx_hash: tx,
    cert_index: 0,
    governance_type: 'info_action',
    status: null,
    deposit: '0',
    return_address: null,
    submitted_epoch: 5,
    submitted_at: null,
    expiration: 11,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: null,
    anchor_hash: null,
    ...fields,
  };
}
const tally = (spo: boolean) => ({
  open: false,
  power_epoch: 11,
  drep: {
    votes: { yes: 1, no: 0, abstain: 1 },
    lovelace: {
      yes: '30',
      no: '0',
      abstain: '10',
      not_voted: '60',
      always_no_confidence: '500',
    },
  },
  spo: {
    votes: { yes: 1, no: 0, abstain: 0 },
    lovelace: spo
      ? {
          yes: '20',
          no: '0',
          abstain: '0',
          not_voted: '80',
          always_abstain: '0',
          always_no_confidence: '0',
        }
      : null,
  },
  constitutional_committee: { yes: 1, no: 0, abstain: 0 },
});

function setup(
  actions: GatewayAction[],
  route: (r: string, q?: Record<string, unknown>) => unknown,
  listed = true,
) {
  const read = vi.fn((r: string, q?: Record<string, unknown>) => {
    if (r === 'tip')
      return Promise.resolve(envelope({ network: 'preview' }, 12));
    if (r === 'committee')
      return Promise.resolve(envelope(committee(q?.epoch as number), 12));
    if (r === 'votes') return Promise.resolve(envelope([], 12));
    const answer = route(r, q);
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(envelope(answer, 12));
  });
  const chain = {
    readGatewayGovernance: read,
    getEpochParameters: vi.fn((epoch: number) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 10,
        committee_min_size: '1',
      }),
    ),
  } as unknown as BlockfrostService;
  const store = new Map<string, unknown>();
  const cache: ChainCache = {
    get: <T>(k: string) => Promise.resolve((store.get(k) as T) ?? null),
    set: (k: string, v: unknown) => {
      store.set(k, structuredClone(v));
      return Promise.resolve();
    },
  };
  const byRef = new Map(actions.map((a) => [actionRef(a), a]));
  const gateway = {
    byIds: (refs: readonly string[]) =>
      Promise.resolve(
        new Map([...byRef].filter(([ref]) => refs.includes(ref))),
      ),
    listActions: listed
      ? vi.fn().mockResolvedValue({
          actions,
          epoch: 12,
          updatedAt: '2026-12-05T00:00:00.000Z',
        })
      : vi.fn().mockRejectedValue(new Error('down')),
    description: vi.fn().mockResolvedValue(null),
  } as unknown as GatewayActions;
  const votes = new GatewayVotes(chain, cache, gateway);
  return {
    read,
    store,
    service: new VotingBodiesAnalyticsService(chain, gateway, votes),
  };
}

beforeEach(() => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  resetProfileMetricsCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetProfileMetricsCache();
});

describe('voting bodies analytics from the Cardano gateway', () => {
  it('reads closed actions, tallies and committee seats from gateway routes only', async () => {
    const closed = action(1, { expired_epoch: 11 });
    const open = action(2, {});
    const { service, read, store } = setup([closed, open], (r) =>
      r.endsWith('/tally') ? tally(true) : new Error(`unexpected ${r}`),
    );
    const result = await service.getVotingBodies(10, 12);
    expect(result.closedActions).toBe(1);
    expect(result.turnout.status).toBe('complete');
    expect(result.turnout.source).toMatch(/Cardano gateway/);
    const drep = result.turnout.points.find((p) => p.body === 'drep');
    // 40 cast over 40 cast + 60 not voted; automatic options are not in the denominator.
    expect(drep).toMatchObject({
      actionId: closed.id,
      closedEpoch: 11,
      yes: 75,
      abstain: 25,
      turnout: 40,
      denominator: 'epoch_snapshot',
    });
    expect(result.turnout.points.find((p) => p.body === 'spo')).toMatchObject({
      yes: 100,
      turnout: 20,
    });
    expect(result.coverage.poolSnapshotsFromEpoch).toBe(11);
    expect(result.committee.points.map((p) => p.epoch)).toEqual([10, 11, 12]);
    expect(read.mock.calls.filter(([r]) => r.endsWith('/tally'))).toHaveLength(
      1,
    );
    // A closed action's tally is final: kept in the shared, network-scoped cache.
    expect([...store.keys()].some((k) => k.startsWith('tally:'))).toBe(true);
  });

  it('leaves pool turnout unavailable with the reason instead of zero', async () => {
    const { service } = setup([action(1, { expired_epoch: 11 })], () =>
      tally(false),
    );
    const result = await service.getVotingBodies(10, 12);
    const spo = result.turnout.points.find((p) => p.body === 'spo');
    expect(spo?.turnout).toBeNull();
    expect(spo?.reasons).toContain('complete_pool_snapshot_unavailable');
    expect(result.turnout.status).toBe('partial');
    expect(result.coverage.poolSnapshotsFromEpoch).toBeNull();
  });

  it('omits an action whose tally fails and marks the series partial', async () => {
    const ok = action(1, { expired_epoch: 11 });
    const bad = action(2, { ratified_epoch: 10 });
    const { service } = setup([ok, bad], (r) =>
      r.includes(bad.tx_hash) ? new Error('timeout') : tally(true),
    );
    const result = await service.getVotingBodies(10, 12);
    expect(result.closedActions).toBe(2);
    expect(result.turnout.points.every((p) => p.actionId === ok.id)).toBe(true);
    expect(result.turnout.status).toBe('partial');
    const info = result.votesByType.points.find(
      (p) => p.type === 'info_action' && p.body === 'drep',
    );
    expect(info).toMatchObject({ closedActions: 2, eligibleActions: 1 });
  });

  it('keeps committee seats when proposals are unavailable', async () => {
    const { service } = setup([], () => tally(true), false);
    const result = await service.getVotingBodies(10, 12);
    expect(result.closedActions).toBeNull();
    expect(result.turnout.status).toBe('unavailable');
    expect(result.committee.points).toHaveLength(3);
  });

  it('keeps the verified closed-action count when tallies are out of budget and committee is disabled', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    const { service, read } = setup([action(1, { expired_epoch: 11 })], () =>
      Object.assign(new Error('budget_exhausted'), { status: 503 }),
    );
    const result = await service.getVotingBodies(10, 12);
    expect(result).toMatchObject({
      period: { from: 10, to: 12 },
      chainEpoch: 12,
      closedActions: 1,
      votesByType: { status: 'unavailable', points: [] },
      turnout: { status: 'unavailable', points: [] },
      committee: { status: 'unavailable', points: [] },
      coverage: { poolSnapshotsFromEpoch: null },
    });
    expect(read).not.toHaveBeenCalledWith('votes', expect.anything());
  });

  it('keeps seats and terms independent of failed tallies and vote history', async () => {
    const { service, read } = setup(
      [action(1, { expired_epoch: 11 })],
      () => new Error('budget_exhausted'),
    );
    const result = await service.getVotingBodies(10, 12);
    expect(result.votesByType.status).toBe('unavailable');
    expect(result.committee.points.map((p) => p.epoch)).toEqual([10, 11, 12]);
    expect(read).not.toHaveBeenCalledWith('votes', expect.anything());
  });

  it('marks committee history unavailable without hiding tallies when no epoch answers', async () => {
    const { service, read } = setup([action(1, { expired_epoch: 11 })], () =>
      tally(true),
    );
    const load = read.getMockImplementation();
    read.mockImplementation((r, q) =>
      r === 'committee' ? Promise.reject(new Error('down')) : load(r, q),
    );
    const result = await service.getVotingBodies(10, 12);
    expect(result.closedActions).toBe(1);
    expect(result.turnout.status).not.toBe('unavailable');
    expect(result.committee).toMatchObject({
      status: 'unavailable',
      points: [],
    });
  });

  it('reads committee history while tallies are still loading', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { service, read } = setup([action(1, { expired_epoch: 11 })], () =>
      tally(true),
    );
    const load = read.getMockImplementation();
    read.mockImplementation(async (r, q) => {
      if (r.endsWith('/tally')) await gate;
      return load(r, q);
    });
    const pending = service.getVotingBodies(10, 12);
    await vi.waitFor(() =>
      expect(read).toHaveBeenCalledWith('committee', expect.anything()),
    );
    release();
    expect((await pending).turnout.status).toBe('complete');
  });

  it('returns 503 when the tip is available but both analytics sources are down', async () => {
    const { service, read } = setup([], () => tally(true), false);
    const load = read.getMockImplementation();
    read.mockImplementation((r, q) =>
      r === 'committee' ? Promise.reject(new Error('down')) : load(r, q),
    );
    await expect(service.getVotingBodies(10, 12)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('returns 503 when neither the tip nor proposals can be read', async () => {
    const { service, read } = setup([], () => tally(true), false);
    read.mockRejectedValue(new Error('down'));
    await expect(service.getVotingBodies(10, 12)).rejects.toMatchObject({
      status: 503,
    });
  });
});
