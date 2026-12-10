import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { Logger } from '@nestjs/common';
import { bech32 } from 'bech32';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { canonicalActionId } from 'src/proposals/proposal-votes.service';
import {
  actionRef,
  type ChainCache,
  type GatewayAction,
  type GatewayActions,
} from './gateway-actions';
import { GatewayVotes, type GatewayVote } from './gateway-votes';
import { loadGovernanceTallies } from './governance-tally-source';

const TX = 'ab'.repeat(32);
const key = (prefix: string, header: number | null, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(
      Buffer.from([
        ...(header === null ? [] : [header]),
        ...Array<number>(28).fill(fill),
      ]),
    ),
    128,
  );
const hot = (n: number) => key('cc_hot', 0x02, n);
const action = (
  index: number,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => ({
  id: canonicalActionId(`${TX}#${index}`),
  tx_hash: TX,
  cert_index: index,
  governance_type: 'info_action',
  status: 'expired',
  deposit: null,
  return_address: null,
  submitted_epoch: 10,
  submitted_at: null,
  expiration: 16,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: 17,
  anchor_url: null,
  anchor_hash: null,
  ...overrides,
});
const open = (index: number) =>
  action(index, { status: 'voting_open', expiration: 40, expired_epoch: null });
const tally = (a: GatewayAction, overrides: Record<string, unknown> = {}) => ({
  id: a.id,
  tx_hash: a.tx_hash,
  cert_index: a.cert_index,
  open: a.expired_epoch === null,
  power_epoch: a.expired_epoch ?? 30,
  drep: {
    votes: { yes: 3, no: 1, abstain: 0 },
    lovelace: {
      yes: '600',
      no: '100',
      abstain: '0',
      not_voted: '200',
      inactive: '50',
      always_abstain: '10',
      always_no_confidence: '100',
    },
  },
  spo: {
    votes: { yes: 2, no: 0, abstain: 0 },
    lovelace: {
      yes: '500',
      no: '0',
      abstain: '0',
      not_voted: '500',
      always_abstain: '0',
      always_no_confidence: '0',
    },
  },
  constitutional_committee: { yes: 1, no: 0, abstain: 0 },
  ...overrides,
});
const vote = (
  a: GatewayAction,
  role: GatewayVote['voter_role'],
  voter: string,
  choice: GatewayVote['vote'],
  epoch: number,
  n: number,
): GatewayVote => ({
  tx_hash: n.toString(16).padStart(64, '0'),
  cert_index: 0,
  proposal_id: a.id,
  proposal_tx_hash: a.tx_hash,
  proposal_cert_index: a.cert_index,
  voter_role: role,
  voter,
  voter_has_script: role === 'spo' ? null : false,
  vote: choice,
  counted: true,
  epoch,
  slot: n,
  voted_at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
  anchor_url: null,
  anchor_hash: null,
  voting_power: role === 'drep' ? '100' : null,
  power_epoch: epoch,
});
const member = (cold: number, h: number) => ({
  cold_id: key('cc_cold', 0x12, cold),
  cold_has_script: false,
  status: 'authorized',
  expiration_epoch: 99,
  hot_id: hot(h),
  hot_has_script: false,
});
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 30,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data,
  next_cursor,
});

function setup(
  actions: GatewayAction[],
  votes: GatewayVote[] = [],
  options: {
    tallies?: (a: GatewayAction) => unknown;
    major?: number;
    cache?: ChainCache;
  } = {},
) {
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  const byRef = new Map(actions.map((a) => [actionRef(a), a]));
  const gateway = {
    byIds: (refs: string[]) =>
      Promise.resolve(
        new Map([...byRef].filter(([ref]) => refs.includes(ref))),
      ),
    description: () => Promise.resolve(null),
  } as unknown as GatewayActions;
  const read = vi.fn(
    (route: string, query: Record<string, string | number> = {}) => {
      if (route === 'tip')
        return Promise.resolve(envelope({ network: 'preview' }));
      if (route === 'committee')
        return Promise.resolve(
          envelope({
            epoch: query.epoch,
            no_confidence: false,
            quorum: { numerator: '2', denominator: '3' },
            proposal_id: null,
            members: [member(1, 7), member(2, 9)],
          }),
        );
      const tallyRoute = /^proposals\/([0-9a-f]{64})\/(\d+)\/tally$/.exec(
        route,
      );
      if (tallyRoute) {
        const a = byRef.get(`${tallyRoute[1]}#${tallyRoute[2]}`);
        return Promise.resolve(
          envelope(options.tallies ? options.tallies(a) : tally(a)),
        );
      }
      if (route === 'votes') {
        const rows = votes.filter(
          (v) =>
            (!query.proposal || v.proposal_id === query.proposal) &&
            (!query.voter_role || v.voter_role === query.voter_role),
        );
        const start = Number(query.after ?? 0);
        const limit = Number(query.limit);
        const page = rows.slice(start, start + limit);
        return Promise.resolve(
          envelope(
            page,
            start + limit < rows.length ? String(start + limit) : null,
          ),
        );
      }
      return Promise.reject(new Error(`unexpected ${route}`));
    },
  );
  const parameters = vi.fn((epoch: number) =>
    Promise.resolve<Record<string, unknown>>({
      epoch,
      protocol_major_ver: options.major ?? 10,
      dvt_motion_no_confidence: 0.67,
      pvt_motion_no_confidence: 0.51,
    }),
  );
  const chain = {
    readGatewayGovernance: read,
    getEpochParameters: parameters,
  } as unknown as BlockfrostService;
  const store = new Map<string, unknown>();
  const cache: ChainCache = options.cache ?? {
    get: <T>(k: string) => Promise.resolve((store.get(k) as T) ?? null),
    set: (k: string, v: unknown) => {
      store.set(k, structuredClone(v));
      return Promise.resolve();
    },
  };
  const service = new GatewayVotes(chain, cache, gateway);
  const routes = () =>
    read.mock.calls.map(([route, q]) =>
      route === 'votes' ? `votes:${q?.voter_role ?? 'all'}` : route,
    );
  return { service, read, chain, cache, store, gateway, routes, parameters };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('action tallies from the Cardano gateway', () => {
  it('reads the tally route and the committee votes, never a database', async () => {
    const a = action(0);
    const f = setup(
      [a],
      [vote(a, 'constitutional_committee', hot(7), 'yes', 15, 1)],
    );
    const result = await f.service.tallies([a.id]);
    const t = result.get(a.id);
    expect(t?.tallies.find((b) => b.body === 'drep')).toMatchObject({
      yes: 3,
      no: 1,
      yesStakeLovelace: '600',
      yesPercentage: 60,
    });
    expect(t?.tallies.find((b) => b.body === 'committee')).toMatchObject({
      yes: 1,
      membersSeated: 2,
      seatedYes: 1,
      yesPercentage: 50,
    });
    expect(t).toMatchObject({
      evaluationEpoch: 17,
      tallyState: 'final',
      drep_yes_count: 3,
      spo_yes_count: 2,
      cc_yes_count: 1,
    });
    expect(f.read).toHaveBeenCalledWith(`proposals/${TX}/0/tally`);
    expect(f.read).toHaveBeenCalledWith('votes', {
      proposal: a.id,
      voter_role: 'constitutional_committee',
      limit: 100,
    });
  });

  it('accepts hash/index ids and leaves out actions the ledger does not have', async () => {
    const a = action(1);
    const f = setup([a]);
    const result = await f.service.tallies([`${TX}#1`, `${TX}#9`, 'nonsense']);
    expect([...result.keys()]).toEqual([`${TX}#1`]);
  });

  it('serves a closed action from the shared cache without a gateway request', async () => {
    const a = action(0);
    const f = setup(
      [a],
      [vote(a, 'constitutional_committee', hot(7), 'yes', 15, 1)],
    );
    await f.service.tallies([a.id]);
    const again = setup([a], [], { cache: f.cache });
    const result = await again.service.tallies([a.id]);
    expect(result.get(a.id)?.cc_yes_count).toBe(1);
    expect(
      again.routes().filter((r) => r !== 'tip' && r !== 'committee'),
    ).toEqual([]);
  });

  it('re-reads an open action after a minute, and only from memory before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const a = open(2);
    const f = setup([a]);
    await f.service.tallies([a.id]);
    const first = f.read.mock.calls.length;
    await f.service.tallies([a.id]);
    expect(f.read.mock.calls.length).toBe(first);
    expect(f.store.size).toBe(0);
    vi.setSystemTime(Date.now() + 61_000);
    await f.service.tallies([a.id]);
    expect(f.routes()).toContain(`proposals/${TX}/2/tally`);
    expect(
      f.routes().filter((r) => r === `proposals/${TX}/2/tally`),
    ).toHaveLength(2);
  });

  it('leaves out an action whose tally cannot be read, keeps the others, and holds the retry', async () => {
    const [a, b] = [action(0), action(1)];
    let failures = 0;
    const f = setup([a, b], [], {
      tallies: (x) => {
        if (x === a && failures++ === 0) throw new Error('503');
        return tally(x);
      },
    });
    const result = await f.service.tallies([a.id, b.id]);
    expect([...result.keys()]).toEqual([b.id]);
    const calls = f.read.mock.calls.length;
    await f.service.tallies([a.id]);
    expect(f.read.mock.calls.length).toBe(calls);
  });

  it('keeps cast committee counts but no membership when committee votes cannot be read', async () => {
    const a = action(0);
    const f = setup([a]);
    const read = f.read.getMockImplementation();
    f.read.mockImplementation((route, q) =>
      route === 'votes' ? Promise.reject(new Error('503')) : read(route, q),
    );
    const committee = (await f.service.tallies([a.id]))
      .get(a.id)
      ?.tallies.find((t) => t.body === 'committee');
    expect(committee).toMatchObject({
      yes: 1,
      membersSeated: null,
      yesPercentage: null,
    });
    expect(committee?.availability).toContain(
      'committee_membership_unavailable',
    );
  });

  it('resolves the latest committee vote across a hot-key rotation', async () => {
    const a = action(0);
    const f = setup(
      [a],
      [
        {
          ...vote(a, 'constitutional_committee', hot(7), 'yes', 14, 1),
          counted: false,
        },
        vote(a, 'constitutional_committee', hot(7), 'no', 15, 2),
      ],
    );
    const committee = (await f.service.tallies([a.id]))
      .get(a.id)
      ?.tallies.find((t) => t.body === 'committee');
    expect(committee).toMatchObject({ seatedYes: 0, seatedNo: 2 });
  });

  it('takes silent pool defaults from the tally alone, without reading pools or SPO votes', async () => {
    const silent = (a: GatewayAction) =>
      tally(a, {
        spo: {
          votes: { yes: 2, no: 0, abstain: 0 },
          lovelace: {
            yes: '500',
            no: '0',
            abstain: '0',
            not_voted: '500',
            always_abstain: '200',
            always_no_confidence: '100',
          },
        },
      });
    const info = action(0);
    const motion = action(1, { governance_type: 'no_confidence' });
    const f = setup([info, motion], [], { tallies: silent });
    const result = await f.service.tallies([info.id, motion.id]);
    const spo = (id: string) =>
      result.get(id)?.tallies.find((t) => t.body === 'spo');
    // Not a motion: always-no-confidence pools count no, always-abstain pools
    // drop out, the other 200 silent lovelace count no.
    expect(spo(info.id)).toMatchObject({
      yesPercentage: 62.5,
      noPercentage: 37.5,
    });
    // A motion of no confidence counts the always-no-confidence pools as yes.
    expect(spo(motion.id)).toMatchObject({
      yesPercentage: 75,
      noPercentage: 25,
    });
    expect(f.routes().filter((r) => r.endsWith('/tally'))).toEqual([
      `proposals/${TX}/0/tally`,
      `proposals/${TX}/1/tally`,
    ]);
    expect(
      f
        .routes()
        .filter((r) => r.startsWith('spo-distribution') || r === 'votes:spo'),
    ).toEqual([]);
  });

  it('leaves pool percentages unavailable when the tally has no pool defaults, and reads nothing else', async () => {
    const a = action(0);
    const f = setup([a], [], {
      tallies: (x) =>
        tally(x, {
          spo: {
            votes: { yes: 2, no: 0, abstain: 0 },
            lovelace: { yes: '500', no: '0', abstain: '0', not_voted: '500' },
          },
        }),
    });
    const t = (await f.service.tallies([a.id])).get(a.id);
    expect(t).toMatchObject({ spo_yes_count: 2, drep_yes_count: 3 });
    expect(t?.tallies.find((b) => b.body === 'spo')).toMatchObject({
      yesPercentage: null,
      noPercentage: null,
    });
    expect(
      f
        .routes()
        .filter((r) => r.startsWith('spo-distribution') || r === 'votes:spo'),
    ).toEqual([]);
    // A closed tally without pool defaults is not kept for good: a gateway
    // that later gives them is read again.
    expect(f.store.has(`tally:v2:${actionRef(a)}`)).toBe(false);
  });

  it('needs no pool defaults when no pool stake is silent', async () => {
    const a = action(0);
    const f = setup([a], [], {
      tallies: (x) =>
        tally(x, {
          spo: {
            votes: { yes: 2, no: 0, abstain: 0 },
            lovelace: { yes: '600', no: '400', abstain: '0', not_voted: '0' },
          },
        }),
    });
    const spo = (await f.service.tallies([a.id]))
      .get(a.id)
      ?.tallies.find((t) => t.body === 'spo');
    expect(spo).toMatchObject({ yesPercentage: 60, noPercentage: 40 });
    expect(f.store.has(`tally:v2:${actionRef(a)}`)).toBe(true);
  });

  it('re-reads a closed tally cached before the gateway gave pool defaults', async () => {
    const a = action(0);
    const f = setup([a]);
    const legacy = tally(a, {
      spo: {
        votes: { yes: 2, no: 0, abstain: 0 },
        lovelace: { yes: '500', no: '0', abstain: '0', not_voted: '500' },
      },
    });
    f.store.set(`tally:${actionRef(a)}`, legacy);
    const spo = (await f.service.tallies([a.id]))
      .get(a.id)
      ?.tallies.find((t) => t.body === 'spo');
    expect(spo?.yesPercentage).toBe(50);
    expect(f.routes()).toContain(`proposals/${TX}/0/tally`);
    expect(f.store.has(`tally:v2:${actionRef(a)}`)).toBe(true);
  });

  it('reads one action vote page and preserves the opaque continuation', async () => {
    const a = action(0);
    const row = vote(a, 'drep', 'drep1', 'yes', 15, 1);
    const f = setup([a]);
    f.read.mockResolvedValueOnce(envelope([row], 'opaque:next/+'));
    await expect(
      f.service.actionVotesPage(a, 'drep', {
        after: 'opaque:start/+',
        limit: 1,
      }),
    ).resolves.toEqual({
      rows: [row],
      nextCursor: 'opaque:next/+',
      indexedSlot: 1,
    });
    expect(f.read).toHaveBeenCalledExactlyOnceWith('votes', {
      proposal: a.id,
      voter_role: 'drep',
      order: 'desc',
      after: 'opaque:start/+',
      limit: 1,
    });
  });

  it('rejects rows from another proposal or role', async () => {
    const a = action(0);
    const f = setup([a]);
    for (const row of [
      vote(action(1), 'drep', 'drep1', 'yes', 15, 1),
      vote(a, 'spo', 'pool1', 'yes', 15, 1),
    ]) {
      f.read.mockResolvedValueOnce(envelope([row]));
      await expect(
        f.service.actionVotesPage(a, 'drep', { limit: 1 }),
      ).rejects.toThrow('Unexpected action vote');
    }
  });

  it('follows every page of votes until the cursor ends', async () => {
    const a = action(0);
    const rows = Array.from({ length: 230 }, (_, i) =>
      vote(a, 'drep', `drep${i}`, 'yes', 15, i + 1),
    );
    const f = setup([a], rows);
    expect(await f.service.actionVotes(a, 'drep')).toHaveLength(230);
    expect(f.routes().filter((r) => r === 'votes:drep')).toHaveLength(3);
  });

  it('leaves every tally out while the action batch cannot be read', async () => {
    const f = setup([action(0)]);
    vi.spyOn(f.gateway, 'byIds').mockRejectedValue(new Error('503'));
    expect(await f.service.tallies([action(0).id])).toEqual(new Map());
  });

  it('leaves unknown actions out and loads known ones in one batch', async () => {
    const a = action(0);
    const f = setup([a]);
    const readActions = vi.spyOn(f.gateway, 'byIds');
    const result = await f.service.tallies([a.id, `${TX}#9`]);
    expect([...result.keys()]).toEqual([a.id]);
    expect(readActions).toHaveBeenCalledExactlyOnceWith([
      actionRef(a),
      `${TX}#9`,
    ]);
  });

  it('reads nothing for no actions', async () => {
    const f = setup([action(0)]);
    expect(await f.service.tallies([])).toEqual(new Map());
    expect(f.read).not.toHaveBeenCalled();
  });

  it('keeps counts with unavailable thresholds when epoch parameters cannot be read', async () => {
    const a = action(0, { governance_type: 'hard_fork_initiation' });
    const f = setup([a]);
    f.parameters.mockRejectedValue(new Error('503'));
    const t = (await f.service.tallies([a.id])).get(a.id);
    expect(t).toMatchObject({ drep_yes_count: 3, bootstrapPhase: null });
    expect(
      t?.tallies.filter((b) => b.body !== 'committee').map((b) => b.threshold),
    ).toEqual([null, null]);
  });

  it('uses no-confidence committee-update thresholds, never a guessed confidence', async () => {
    const a = action(0, { governance_type: 'new_committee' });
    const f = setup([a]);
    const read = f.read.getMockImplementation();
    f.read.mockImplementation((route, q) =>
      route === 'committee'
        ? Promise.resolve(
            envelope({
              epoch: q?.epoch,
              no_confidence: true,
              quorum: null,
              proposal_id: null,
              members: [],
            }),
          )
        : read(route, q),
    );
    f.parameters.mockImplementation((epoch) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 10,
        dvt_committee_no_confidence: 0.6,
        pvt_committee_no_confidence: 0.51,
        dvt_committee_normal: 0.67,
        pvt_committee_normal: 0.6,
      }),
    );
    const t = (await f.service.tallies([a.id])).get(a.id);
    expect(t?.tallies.map((b) => b.threshold)).toEqual([60, 51]);
  });

  it('answers through loadGovernanceTallies for consumers that hold the chain service', async () => {
    const a = action(0);
    const f = setup([a]);
    const result = await loadGovernanceTallies(null, f.chain, [a.id]);
    expect(result.get(a.id)?.drep_yes_count).toBe(3);
  });
});

describe('DRep vote log', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  const a = action(0);
  const rows = Array.from({ length: 250 }, (_, i) =>
    vote(a, 'drep', `drep${i}`, 'yes', 15, i + 1),
  );
  const drepPages = (f: ReturnType<typeof setup>) =>
    f.read.mock.calls
      .filter(([route]) => route === 'votes')
      .map(([, q]) => q?.after ?? 'start');

  it('keeps full pages in the shared cache and re-reads only the tail', async () => {
    const f = setup([a], rows);
    expect(await f.service.drepVotes()).toHaveLength(250);
    expect(drepPages(f)).toEqual(['start', '100', '200']);
    const again = setup([a], rows, { cache: f.cache });
    expect(await again.service.drepVotes()).toHaveLength(250);
    expect(drepPages(again)).toEqual(['200']);
  });

  it('serves the log from memory for a minute, then reads from the last full page', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const f = setup([a], rows);
    await f.service.drepVotes();
    await f.service.drepVotes();
    expect(drepPages(f)).toHaveLength(3);
    vi.setSystemTime(Date.now() + 61_000);
    expect(await f.service.drepVotes()).toHaveLength(250);
    expect(drepPages(f).slice(3)).toEqual(['200']);
  });

  it('keeps the last log through a failed refresh, and is unavailable without one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const f = setup([a], rows);
    await f.service.drepVotes();
    f.read.mockRejectedValue(new Error('503'));
    vi.setSystemTime(Date.now() + 61_000);
    expect(await f.service.drepVotes()).toHaveLength(250);
    const empty = setup([a], rows);
    empty.read.mockRejectedValue(new Error('503'));
    await expect(empty.service.drepVotes()).rejects.toMatchObject({
      status: 503,
    });
  });

  it('rebuilds the whole log after 15 minutes instead of retaining a rolled-back full page', async () => {
    const live = [...rows];
    const f = setup([a], live);
    await f.service.drepVotes();
    const removed = live[150].tx_hash;
    live.splice(
      150,
      100,
      ...rows.slice(150).map((v) => ({
        ...v,
        tx_hash: `ff${v.tx_hash.slice(2)}`,
      })),
    );
    // Tail refreshes must not extend the lifetime of the retained prefix.
    vi.setSystemTime(Date.now() + 14 * 60_000);
    await f.service.drepVotes();
    vi.setSystemTime(Date.now() + 60_000);
    const refreshed = await f.service.drepVotes();
    expect(refreshed.some((v) => v.tx_hash === removed)).toBe(false);
    expect(drepPages(f).slice(-3)).toEqual(['start', '100', '200']);
  });

  it('replaces a rolled-back vote log instead of appending to its old prefix', async () => {
    const f = setup([a], rows);
    await f.service.drepVotes();
    const read = f.read.getMockImplementation();
    let discarded = false;
    f.read.mockImplementation((route, q) => {
      if (!discarded && route === 'votes' && q?.after) {
        discarded = true;
        throw new GatewayGovernanceUnavailable(route, 409);
      }
      return read(route, q);
    });
    vi.setSystemTime(Date.now() + 61_000);
    expect(await f.service.drepVotes()).toHaveLength(rows.length);
    expect(drepPages(f).slice(-3)).toEqual(['start', '100', '200']);
    expect(
      f.read.mock.calls
        .filter(([route]) => route === 'votes')
        .every(([, q]) => q.order === 'asc'),
    ).toBe(true);
  });

  it('does not resurrect expired shared pages after a restart', async () => {
    const f = setup([a], rows);
    await f.service.drepVotes();
    vi.setSystemTime(Date.now() + 15 * 60_000);
    const again = setup([a], rows.slice(0, 150), { cache: f.cache });
    expect(await again.service.drepVotes()).toHaveLength(150);
    expect(drepPages(again)).toEqual(['start', '100']);
  });

  it('refuses an expired log during an outage and retries after a bounded cooldown', async () => {
    const f = setup([a], rows);
    await f.service.drepVotes();
    const read = f.read.getMockImplementation();
    f.read.mockRejectedValue(new Error('503'));
    vi.setSystemTime(Date.now() + 15 * 60_000);
    await expect(f.service.drepVotes()).rejects.toMatchObject({ status: 503 });
    const calls = f.read.mock.calls.length;
    await expect(f.service.drepVotes()).rejects.toMatchObject({ status: 503 });
    expect(f.read).toHaveBeenCalledTimes(calls);
    f.read.mockImplementation(read);
    vi.setSystemTime(Date.now() + 5_000);
    expect(await f.service.drepVotes()).toHaveLength(250);
  });

  it('does not publish a refresh that crosses its generation boundary', async () => {
    const f = setup([a], rows);
    const read = f.read.getMockImplementation();
    f.read.mockImplementation((route, q) => {
      if (route === 'votes' && q?.after === '200')
        vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));
      return read(route, q);
    });
    await expect(f.service.drepVotes()).rejects.toMatchObject({ status: 503 });
    f.read.mockImplementation(read);
    vi.setSystemTime(Date.now() + 5_000);
    expect(await f.service.drepVotes()).toHaveLength(250);
    expect(drepPages(f).slice(-3)).toEqual(['start', '100', '200']);
  });

  it('ignores legacy immortal cache entries and expires new full pages', async () => {
    const values = new Map<string, unknown>([
      ['votes:drep:v2:1963584:after:start', { rows, next: '200' }],
    ]);
    const cache: ChainCache = {
      get: <T>(key: string) => Promise.resolve((values.get(key) as T) ?? null),
      set: vi.fn(() => Promise.resolve()),
    };
    const f = setup([a], rows, { cache });
    expect(await f.service.drepVotes()).toHaveLength(250);
    expect(drepPages(f)).toEqual(['start', '100', '200']);
    expect(cache.set).toHaveBeenCalledTimes(2);
    expect(cache.set).toHaveBeenCalledWith(
      expect.stringContaining('votes:drep:v3:'),
      expect.any(Object),
      900,
    );
  });

  it('warms the log in the background on boot, and a request during warm-up shares that load', async () => {
    const f = setup([a], rows);
    expect(f.service.onApplicationBootstrap()).toBeUndefined();
    expect(await f.service.drepVotes()).toHaveLength(250);
    expect(drepPages(f)).toEqual(['start', '100', '200']);
  });

  it('stops the warm-up with one warning at the first gateway failure, then answers 503', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const f = setup([a], rows);
    f.read.mockRejectedValue(new Error('503'));
    await expect(f.service.warm()).resolves.toBeUndefined();
    expect(drepPages(f)).toEqual(['start']);
    expect(warn).toHaveBeenCalledTimes(1);
    await expect(f.service.drepVotes()).rejects.toMatchObject({ status: 503 });
    expect(drepPages(f)).toEqual(['start']);
    warn.mockRestore();
  });
});

describe('without a registered gateway', () => {
  it('loadGovernanceTallies leaves every tally out rather than read another source', async () => {
    expect(
      await loadGovernanceTallies(null, {} as BlockfrostService, ['x']),
    ).toEqual(new Map());
  });
});
