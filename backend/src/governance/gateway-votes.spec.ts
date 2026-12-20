import { Logger } from '@nestjs/common';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { canonicalActionId } from 'src/proposals/proposal-votes.service';
import {
  actionRef,
  type ChainCache,
  type GatewayAction,
  type GatewayActions,
} from './gateway-actions';
import {
  GatewayVotes,
  type GatewayVote,
  type GatewayVoter,
} from './gateway-votes';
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
    not_voted_count: 7,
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
const voter = (
  role: GatewayVoter['voter_role'],
  id: string,
  choice: GatewayVoter['vote'],
  overrides: Partial<GatewayVoter> = {},
): GatewayVoter => ({
  voter_role: role,
  voter: id,
  voter_has_script: role === 'spo' ? null : false,
  vote: choice,
  block_time: '2026-01-01T00:00:00Z',
  epoch: 15,
  tx_hash: 'cd'.repeat(32),
  anchor_url: null,
  anchor_hash: null,
  voting_power: role === 'drep' ? '100' : null,
  power_epoch: 17,
  replaced: null,
  name: null,
  ticker: null,
  ...overrides,
});
const choices = (data: GatewayVoter[]) => ({
  yes: data.filter((v) => v.vote === 'yes').length,
  no: data.filter((v) => v.vote === 'no').length,
  abstain: data.filter((v) => v.vote === 'abstain').length,
});
const voters = (
  data: GatewayVoter[],
  { page = 1, limit = 100, total = data.length, counts = choices(data) } = {},
) => ({
  ...envelope(data),
  next_cursor: undefined,
  history: 'unverified',
  pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
  counts,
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

  it('keeps the explicit and uncast stake on an Info action without extra voter reads', async () => {
    const a = action(0, { governance_type: 'info_action' });
    const f = setup([a]);
    const t = (await f.service.tallies([a.id])).get(a.id);
    expect(t?.notVoted).toEqual({
      drep: { count: 7, lovelace: '200' },
      spo: { count: null, lovelace: '500' },
    });
    expect(t?.tallies).toEqual([
      expect.objectContaining({
        body: 'drep',
        yes: 3,
        no: 1,
        yesStakeLovelace: '600',
        noStakeLovelace: '100',
        threshold: null,
      }),
      expect.objectContaining({
        body: 'spo',
        yes: 2,
        no: 0,
        yesStakeLovelace: '500',
        noStakeLovelace: '0',
        threshold: null,
      }),
      expect.objectContaining({ body: 'committee' }),
    ]);
    expect(f.routes().sort()).toEqual([
      'committee',
      `proposals/${TX}/0/tally`,
      'tip',
      'votes:constitutional_committee',
    ]);
  });

  it('does not turn a missing stake snapshot into zero stake', async () => {
    const a = action(0, { governance_type: 'info_action' });
    const f = setup([a], [], {
      tallies: (row) =>
        tally(row, {
          drep: { ...tally(row).drep, not_voted_count: null, lovelace: null },
          spo: {
            ...tally(row).spo,
            not_voted_count: 0,
            lovelace: { ...tally(row).spo.lovelace, not_voted: '0' },
          },
        }),
    });
    const t = (await f.service.tallies([a.id])).get(a.id);
    expect(t?.notVoted).toEqual({
      drep: { count: null, lovelace: null },
      spo: { count: 0, lovelace: '0' },
    });
    expect(t?.tallies.find((row) => row.body === 'drep')).toMatchObject({
      yes: 3,
      no: 1,
      yesStakeLovelace: null,
      noStakeLovelace: null,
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

  it('partitions gateway committee seats from cast counts when committee votes cannot be read', async () => {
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
      membersSeated: 2,
      seatedYes: 1,
      seatedNo: 1,
      seatedNotVoted: 1,
      yesPercentage: 50,
    });
    expect(committee?.availability).not.toContain(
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

  it('walks every committee vote page, for the counted flag the voters list lacks', async () => {
    const a = action(0);
    const rows = Array.from({ length: 230 }, (_, i) =>
      vote(a, 'constitutional_committee', hot(i % 7), 'yes', 15, i + 1),
    );
    const f = setup([a], rows);
    expect(await f.service.committeeVotes(a)).toHaveLength(230);
    expect(
      f.routes().filter((r) => r === 'votes:constitutional_committee'),
    ).toHaveLength(3);
  });

  it('reads one numbered voters page with every filter in a single request', async () => {
    const a = open(0);
    const f = setup([a]);
    const row = voter('drep', 'drep1x', 'no', {
      replaced: { vote: 'yes', epoch: 14 },
      name: 'Ada',
    });
    f.read.mockResolvedValueOnce(
      voters([row], {
        page: 3,
        limit: 10,
        total: 21,
        counts: { yes: 0, no: 21, abstain: 0 },
      }),
    );
    await expect(
      f.service.actionVoters(a, {
        role: 'drep',
        vote: 'no',
        q: 'ada',
        sort: 'newest',
        page: 3,
        limit: 10,
      }),
    ).resolves.toEqual({
      rows: [row],
      total: 21,
      counts: { yes: 0, no: 21, abstain: 0 },
    });
    expect(f.read).toHaveBeenCalledExactlyOnceWith(`proposals/${TX}/0/voters`, {
      role: 'drep',
      vote: 'no',
      q: 'ada',
      sort: 'newest',
      page: 3,
      limit: 10,
    });
  });

  it('rejects a voters page that does not answer the request', async () => {
    const a = open(0);
    const f = setup([a]);
    const yes = voter('drep', 'drep1x', 'yes');
    const answers = [
      voters([voter('spo', 'pool1x', 'yes')]),
      voters([yes], { page: 2 }),
      { ...voters([yes]), counts: { yes: 2, no: 0, abstain: 0 } },
      voters([yes, yes], { limit: 1 }),
    ];
    for (const answer of answers) {
      f.read.mockResolvedValueOnce(answer);
      await expect(
        f.service.actionVoters(a, { role: 'drep', limit: 100 }),
      ).rejects.toThrow('Unexpected action voters page');
    }
    f.read.mockResolvedValueOnce(voters([yes]));
    await expect(
      f.service.actionVoters(a, { role: 'drep', vote: 'no' }),
    ).rejects.toThrow('Unexpected action voters page');
    // A choice filter applies to the counts too, so other choices count zero.
    const no = voter('drep', 'drep1x', 'no');
    f.read.mockResolvedValueOnce(
      voters([no], { total: 2, counts: { yes: 1, no: 1, abstain: 0 } }),
    );
    await expect(
      f.service.actionVoters(a, { role: 'drep', vote: 'no' }),
    ).rejects.toThrow('Unexpected action voters page');
  });

  it('counts a tab with one one-row read, kept for good once the action closes', async () => {
    const a = action(0);
    const f = setup([a]);
    f.read.mockResolvedValueOnce(
      voters([voter('spo', 'pool1x', 'yes')], { limit: 1, total: 1 }),
    );
    const counts = { yes: 1, no: 0, abstain: 0 };
    expect(await f.service.voterCounts(a, 'spo')).toEqual(counts);
    expect(await f.service.voterCounts(a, 'spo')).toEqual(counts);
    expect(f.read).toHaveBeenCalledExactlyOnceWith(`proposals/${TX}/0/voters`, {
      role: 'spo',
      sort: 'power',
      page: 1,
      limit: 1,
    });
    expect(f.store.get(`voter-counts:${actionRef(a)}:spo`)).toEqual(counts);
  });

  it('reads every committee voter in one page and refuses a list that needs more', async () => {
    const a = open(0);
    const f = setup([a]);
    const row = voter('constitutional_committee', hot(7), 'yes');
    f.read.mockResolvedValueOnce(voters([row]));
    expect(await f.service.committeeVoters(a)).toEqual([row]);
    expect(f.read).toHaveBeenCalledExactlyOnceWith(`proposals/${TX}/0/voters`, {
      role: 'constitutional_committee',
      sort: 'oldest',
      page: 1,
      limit: 100,
    });
    const b = open(1);
    f.read.mockResolvedValueOnce(
      voters([row], {
        total: 101,
        counts: { yes: 101, no: 0, abstain: 0 },
      }),
    );
    await expect(f.service.committeeVoters(b)).rejects.toThrow(
      'Committee voters exceed one page',
    );
  });

  it('leaves every tally out while the action batch cannot be read', async () => {
    const f = setup([action(0)]);
    vi.spyOn(f.gateway, 'byIds').mockRejectedValue(new Error('503'));
    expect(await f.service.tallies([action(0).id])).toEqual(new Map());
  });

  it('reports a budget-exhausted tally only to callers opting in, without logging twice', async () => {
    const [a, b] = [action(0), action(1)];
    const route = `proposals/${TX}/0/tally`;
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const f = setup([a, b], [], {
        tallies: (row) => {
          if (row === a)
            throw new GatewayGovernanceUnavailable(
              route,
              503,
              'budget_exhausted',
            );
          return tally(row);
        },
      });
      const result = await f.service.tallies([a.id, b.id, `${TX}#9`], {
        includeUnavailable: true,
      });
      expect(result.get(a.id)).toBeNull();
      expect(result.get(b.id)).toMatchObject({ tallyState: 'final' });
      expect(result.has(`${TX}#9`)).toBe(false);
      expect(await f.service.tallies([a.id])).toEqual(new Map());
      expect(
        warn.mock.calls.filter(([message]) =>
          String(message).startsWith('Gateway tally unavailable'),
        ),
      ).toEqual([['Gateway tally unavailable (status 503: budget_exhausted)']]);
    } finally {
      warn.mockRestore();
    }
  });

  it('marks valid IDs unavailable when the action batch fails for an opt-in caller', async () => {
    const a = action(0);
    const f = setup([a]);
    vi.spyOn(f.gateway, 'byIds').mockRejectedValue(new Error('503'));
    expect(
      await f.service.tallies([a.id, 'nonsense'], { includeUnavailable: true }),
    ).toEqual(new Map([[a.id, null]]));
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

  it('adds display defaults on an open action without changing the tally', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    const a = {
      ...open(0),
      governance_type: 'hard_fork_initiation',
      expiration: 1520,
    };
    const f = setup([a], [], {
      tallies: (row) => tally(row, { power_epoch: 1514 }),
    });
    f.parameters.mockRejectedValueOnce(new Error('503'));
    const read = f.read.getMockImplementation();
    f.read.mockImplementation((route, q) =>
      route === 'committee' ? Promise.reject(new Error('503')) : read(route, q),
    );
    const first = (await f.service.tallies([a.id])).get(a.id);
    expect(first?.bootstrapPhase).toBeNull();
    expect(first?.tallies.map((row) => row.fallbackThreshold)).toEqual([
      60,
      51,
      expect.closeTo(66.67, 2),
    ]);
    expect(
      first?.tallies.every(
        (row) => row.threshold === null && row.yesPercentage === null,
      ),
    ).toBe(true);
    f.parameters.mockImplementation((epoch) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 11,
        dvt_hard_fork_initiation: 0.65,
        pvt_hard_fork_initiation: 0.55,
      }),
    );
    const recovered = (await f.service.tallies([a.id])).get(a.id);
    expect(recovered?.tallies.slice(0, 2).map((row) => row.threshold)).toEqual([
      65,
      expect.closeTo(55),
    ]);
    expect(
      recovered?.tallies
        .slice(0, 2)
        .every((row) => row.fallbackThreshold === undefined),
    ).toBe(true);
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

describe('no DRep vote log', () => {
  it('never reads votes?voter_role=drep without a voter or proposal, and has no warm-up', async () => {
    const actions = [action(0), action(1)];
    const f = setup(actions);
    await f.service.tallies(actions.map((a) => a.id));
    await f.service.committeeVotes(actions[0]);
    const votes = f.read.mock.calls.filter(([route]) => route === 'votes');
    expect(votes.length).toBeGreaterThan(0);
    for (const [, q] of votes) expect(q?.proposal ?? q?.voter).toBeTruthy();
    expect('drepVotes' in f.service).toBe(false);
    expect('actionVotes' in f.service).toBe(false);
    expect('onApplicationBootstrap' in f.service).toBe(false);
  });
});

describe('without a registered gateway', () => {
  it('loadGovernanceTallies leaves every tally out rather than read another source', async () => {
    expect(
      await loadGovernanceTallies(null, {} as BlockfrostService, ['x']),
    ).toEqual(new Map());
  });
});

it('reads turnout through the dedicated proposal endpoint and rejects a different action', async () => {
  const a = action(0);
  const f = setup([a]);
  const body = {
    eligibility: 'eligible',
    status: 'observed',
    eligible_voters: 22,
    voted_voters: 17,
  };
  const data = {
    id: a.id,
    proposed_epoch: 10,
    closed_epoch: null,
    points: [
      {
        epoch: 10,
        cutoff: { kind: 'indexed_tip', slot: 1, block_hash: 'a'.repeat(64) },
        drep: body,
        spo: body,
        constitutional_committee: body,
      },
    ],
  };
  f.read.mockResolvedValueOnce(envelope(data));
  expect(await f.service.turnout(a)).toEqual(data);
  expect(f.routes()).toEqual([`proposals/${TX}/0/turnout`]);
  f.read.mockResolvedValueOnce(envelope(data));
  await expect(f.service.turnout(action(1))).rejects.toThrow(
    'Turnout action mismatch',
  );
});
