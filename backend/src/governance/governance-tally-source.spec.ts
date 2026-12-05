import { bech32 } from 'bech32';
import { STAKE_EPOCHS_SQL } from './stake-epoch-source';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetProfileMetricsCache } from './profile-metrics';
import {
  loadGovernanceTallies,
  TALLY_ACTIONS_SQL,
  TALLY_VOTES_SQL,
} from './governance-tally-source';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
const action = (id: string, epoch: number | null) => ({
  id,
  governance_type: 'hard_fork_initiation',
  expiration_epoch: 40,
  governance_description: null,
  ratified_epoch: epoch,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
});
function setup() {
  const query = vi.fn<(sql: string, params: string[][]) => Promise<unknown[]>>(
    (sql, params) =>
      Promise.resolve(
        sql === TALLY_ACTIONS_SQL
          ? [action('a', 12), action('b', 12), action('open', null)].filter(
              (a) => params[0].includes(a.id),
            )
          : [
              {
                proposal_id: 'a',
                voter: 'd',
                voter_role: 'drep',
                vote: 'yes',
                voting_power_lovelace: '1000000',
                vote_epoch: 10,
              },
              {
                proposal_id: 'a',
                voter: 'c',
                voter_role: 'constitutional_committee',
                vote: 'yes',
                voting_power_lovelace: null,
                vote_epoch: 10,
              },
              {
                proposal_id: 'a',
                voter: 'p',
                voter_role: 'spo',
                vote: 'no',
                voting_power_lovelace: '3000000',
                vote_epoch: 10,
              },
            ],
      ),
  );
  const chain = {
    getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 30 }),
    getEpochParameters: vi.fn<
      (epoch: number) => Promise<Record<string, unknown>>
    >((epoch) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: epoch === 12 ? 9 : 10,
        dvt_hard_fork_initiation: epoch === 12 ? 0.6 : 0.7,
        pvt_hard_fork_initiation: 0.51,
      }),
    ),
  };
  return {
    db: { query } as unknown as DataSource,
    chain: chain as unknown as BlockfrostService,
    query,
    methods: chain,
  };
}
describe('batch tally source', () => {
  beforeEach(() => resetProfileMetricsCache());
  it('shares the cached chain tip across requests and retries a failed parameter read', async () => {
    const { db, chain, methods } = setup();
    methods.getEpochParameters.mockRejectedValueOnce(new Error('offline'));
    const first = await loadGovernanceTallies(db, chain, ['open']);
    expect(first.get('open')?.tallies[0].threshold).toBeNull();
    const second = await loadGovernanceTallies(db, chain, ['open']);
    expect(second.get('open')?.tallies[0].threshold).toBe(70);
    expect(methods.getEpochParameters).toHaveBeenCalledTimes(2);
    expect(methods.getLatestEpoch).toHaveBeenCalledTimes(1);
  });
  it('performs two batch queries and one exact-epoch request per distinct epoch, retaining committee and pool counts', async () => {
    const { db, chain, query, methods } = setup();
    const results = await loadGovernanceTallies(db, chain, [
      'a',
      'b',
      'open',
      'a',
    ]);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledWith(TALLY_ACTIONS_SQL, [['a', 'b', 'open']]);
    expect(
      methods.getEpochParameters.mock.calls.map((c) => c[0]).sort(),
    ).toEqual([12, 30]);
    expect(results.get('a')).toMatchObject({
      bootstrapPhase: true,
      tallyState: 'final',
      evaluationEpoch: 12,
      cc_yes_count: 1,
      spo_no_count: 1,
      drep_yes_stake: 1,
      drep_total_active_stake: null,
    });
    expect(results.get('open')?.tallies[0].threshold).toBe(70);
    expect(results.get('a')?.tallies[1].threshold).toBe(51);
  });
  it('never fetches today parameters for closed actions, coalesces concurrent requests, and rejects wrong-epoch responses', async () => {
    const { db, chain, methods } = setup();
    await Promise.all([
      loadGovernanceTallies(db, chain, ['a']),
      loadGovernanceTallies(db, chain, ['a']),
    ]);
    expect(methods.getEpochParameters).toHaveBeenCalledTimes(1);
    expect(methods.getLatestEpoch).not.toHaveBeenCalled();
    const other = setup();
    other.methods.getEpochParameters.mockResolvedValue({
      epoch: 99,
      protocol_major_ver: 10,
      dvt_hard_fork_initiation: 0.7,
      pvt_hard_fork_initiation: 0.51,
    });
    const results = await loadGovernanceTallies(other.db, other.chain, ['a']);
    expect(results.get('a')?.tallies[0].threshold).toBeNull();
    expect(results.get('a')?.bootstrapPhase).toBeNull();
  });
  it('gateway failure preserves counts with unavailable thresholds; unknown tip is not replaced by a guessed epoch', async () => {
    const { db, chain, methods } = setup();
    methods.getEpochParameters.mockRejectedValue(new Error('offline'));
    methods.getLatestEpoch.mockRejectedValue(new Error('offline'));
    const results = await loadGovernanceTallies(db, chain, ['a', 'open']);
    expect(results.get('a')?.cc_yes_count).toBe(1);
    expect(results.get('open')?.evaluationEpoch).toBeNull();
    expect(results.get('open')?.tallies[0].threshold).toBeNull();
  });
  it('no selected actions means no I/O', async () => {
    const { db, chain, query, methods } = setup();
    expect(await loadGovernanceTallies(db, chain, [])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    expect(methods.getLatestEpoch).not.toHaveBeenCalled();
  });
});

const poolId = (hex: string) =>
  bech32.encode('pool', bech32.toWords(Buffer.from(hex.repeat(28), 'hex')));
afterEach(() => vi.unstubAllEnvs());
describe('stored epoch pool tally integration', () => {
  const pools = ['11', '22', '33', '44'].map(poolId);
  const members = (epoch: number) =>
    [
      ['40', 'none'],
      ['30', 'none'],
      ['20', 'abstain'],
      ['10', 'no_confidence'],
    ].map(([amount, defaultVote], i) => ({
      body: 'spo',
      epoch_no: epoch,
      expected_members: 4,
      voter: pools[i],
      amount_lovelace: amount,
      active: true,
      default_vote: defaultVote,
    }));
  it.each([
    { type: 'no_confidence', major: 10, yes: 62.5, no: 37.5 },
    { type: 'new_committee', major: 10, yes: 50, no: 50 },
    { type: 'hard_fork_initiation', major: 10, yes: 40, no: 60 },
    { type: 'info_action', major: 9, yes: 100, no: 0 },
  ])(
    'feeds complete evaluation stake into $type (protocol $major)',
    async ({ type, major, yes, no }) => {
      vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
      const ids = [
        'a',
        'b',
        ...Array.from({ length: 18 }, (_, i) => `action-${i}`),
      ];
      const query = vi.fn((sql: string) => {
        if (sql === TALLY_ACTIONS_SQL)
          return Promise.resolve(
            ids.map((id) => ({ ...action(id, 12), governance_type: type })),
          );
        if (sql === STAKE_EPOCHS_SQL) return Promise.resolve(members(12));
        return Promise.resolve([
          {
            proposal_id: 'a',
            voter: '11'.repeat(28),
            voter_role: 'spo',
            vote: 'yes',
            voting_power_lovelace: null,
            vote_epoch: 10,
          },
          {
            proposal_id: 'a',
            voter: pools[0],
            voter_role: 'spo',
            vote: 'no',
            voting_power_lovelace: null,
            vote_epoch: 9,
          },
        ]);
      });
      const { chain, methods } = setup();
      methods.getEpochParameters.mockImplementation((epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: major,
          dvt_hard_fork_initiation: 0.6,
          pvt_hard_fork_initiation: 0.51,
        }),
      );
      const result = await loadGovernanceTallies(
        { query } as unknown as DataSource,
        chain,
        ids,
      );
      expect(
        result.get('a')?.tallies.find((t) => t.body === 'spo'),
      ).toMatchObject({ yesPercentage: yes, noPercentage: no });
      expect(result.size).toBe(20);
      expect(result.get('a')?.spo_yes_count).toBe(1);
      expect(result.get('a')?.spo_no_count).toBe(0);
      expect(query).toHaveBeenCalledTimes(3);
      expect(methods.getLatestEpoch).not.toHaveBeenCalled();
    },
  );
  it('uses current epoch only for open actions and keeps incomplete epochs null', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const query = vi.fn((sql: string) => {
      if (sql === TALLY_ACTIONS_SQL)
        return Promise.resolve([action('a', 12), action('open', null)]);
      if (sql === STAKE_EPOCHS_SQL) return Promise.resolve(members(30));
      return Promise.resolve([]);
    });
    const { chain } = setup();
    const result = await loadGovernanceTallies(
      { query } as unknown as DataSource,
      chain,
      ['a', 'open'],
    );
    expect(query).toHaveBeenCalledWith(STAKE_EPOCHS_SQL, [
      ['drep', 'spo'],
      [12, 30],
    ]);
    expect(
      result.get('a')?.tallies.find((t) => t.body === 'spo')?.yesPercentage,
    ).toBeNull();
    expect(
      result.get('open')?.tallies.find((t) => t.body === 'spo'),
    ).toMatchObject({ yesPercentage: 0, noPercentage: 100 });
  });
  it('keeps counts but not a percentage for an unreadable pool voter', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const query = vi.fn((sql: string) => {
      if (sql === TALLY_ACTIONS_SQL) return Promise.resolve([action('a', 12)]);
      if (sql === STAKE_EPOCHS_SQL) return Promise.resolve(members(12));
      return Promise.resolve([
        {
          proposal_id: 'a',
          voter: 'unknown',
          voter_role: 'spo',
          vote: 'yes',
          voting_power_lovelace: null,
          vote_epoch: 10,
        },
      ]);
    });
    const { chain } = setup();
    const result = (
      await loadGovernanceTallies({ query } as unknown as DataSource, chain, [
        'a',
      ])
    ).get('a');
    expect(result?.spo_yes_count).toBe(1);
    expect(
      result?.tallies.find((t) => t.body === 'spo')?.yesPercentage,
    ).toBeNull();
  });
  it('does not add a pool row to non-security parameter changes, with complete stake available', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const query = vi.fn((sql: string) => {
      if (sql === TALLY_ACTIONS_SQL)
        return Promise.resolve([
          {
            ...action('a', 12),
            governance_type: 'parameter_change',
            governance_description: { costModels: {} },
          },
        ]);
      if (sql === STAKE_EPOCHS_SQL) return Promise.resolve(members(12));
      return Promise.resolve([]);
    });
    const { chain } = setup();
    const result = await loadGovernanceTallies(
      { query } as unknown as DataSource,
      chain,
      ['a'],
    );
    expect(result.get('a')?.votingBodies).not.toContain('spo');
  });
});

describe('complete stored committee state', () => {
  afterEach(() => vi.unstubAllEnvs());
  const stored = () => ({
    network: 'preview',
    epochNo: 12,
    source: 'fixture',
    complete: true,
    expectedMemberCount: 2,
    confidence: 'normal',
    thresholdNumerator: 2,
    thresholdDenominator: 3,
    members: [
      {
        coldCredential: 'cold-a',
        hotCredential: 'new',
        voterAliases: ['old', 'new'],
        expirationEpoch: 12,
        resigned: false,
      },
      {
        coldCredential: 'cold-b',
        hotCredential: 'other',
        voterAliases: ['other'],
        expirationEpoch: 15,
        resigned: false,
      },
    ],
  });
  async function load(
    s: unknown = stored(),
    votes = [
      {
        proposal_id: 'a',
        voter: 'old',
        voter_role: 'constitutional_committee',
        vote: 'yes',
        voting_power_lovelace: null,
        vote_epoch: 10,
      },
    ],
    type = 'hard_fork_initiation',
  ) {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const f = setup();
    f.query.mockImplementation((sql) =>
      Promise.resolve(
        sql === TALLY_ACTIONS_SQL
          ? [{ ...action('a', 12), governance_type: type }]
          : [{ votes, committee_epochs: [s] }],
      ),
    );
    return {
      result: (await loadGovernanceTallies(f.db, f.chain, ['a'])).get('a'),
      query: f.query,
    };
  }
  it('uses complete exact-epoch members and threshold in two batch queries', async () => {
    const { result, query } = await load();
    expect(query).toHaveBeenCalledTimes(2);
    expect(result?.tallies.find((t) => t.body === 'committee')).toMatchObject({
      membersSeated: 2,
      yesPercentage: 50,
      noPercentage: 50,
      threshold: (2 / 3) * 100,
      availability: [],
    });
  });
  it('takes only the latest vote across hot-key rotations while preserving cast counts', async () => {
    const { result } = await load(stored(), [
      {
        proposal_id: 'a',
        voter: 'new',
        voter_role: 'constitutional_committee',
        vote: 'no',
        voting_power_lovelace: null,
        vote_epoch: 12,
      },
      {
        proposal_id: 'a',
        voter: 'old',
        voter_role: 'constitutional_committee',
        vote: 'yes',
        voting_power_lovelace: null,
        vote_epoch: 10,
      },
    ]);
    expect(result?.tallies.find((t) => t.body === 'committee')).toMatchObject({
      yes: 1,
      no: 1,
      membersSeated: 2,
      yesPercentage: 0,
      noPercentage: 100,
    });
  });
  it('keeps seated counts aligned after hot-key rotation and abstention', async () => {
    const s = stored();
    s.members.push({
      ...s.members[1],
      coldCredential: 'cold-c',
      hotCredential: 'third',
      voterAliases: ['third'],
    });
    s.expectedMemberCount = 3;
    const { result } = await load(s, [
      {
        proposal_id: 'a',
        voter: 'new',
        voter_role: 'constitutional_committee',
        vote: 'abstain',
        voting_power_lovelace: null,
        vote_epoch: 12,
      },
      {
        proposal_id: 'a',
        voter: 'old',
        voter_role: 'constitutional_committee',
        vote: 'yes',
        voting_power_lovelace: null,
        vote_epoch: 10,
      },
      {
        proposal_id: 'a',
        voter: 'other',
        voter_role: 'constitutional_committee',
        vote: 'yes',
        voting_power_lovelace: null,
        vote_epoch: 10,
      },
    ]);
    expect(result?.tallies.find((t) => t.body === 'committee')).toMatchObject({
      yes: 2,
      no: 0,
      abstain: 1,
      membersSeated: 3,
      seatedYes: 1,
      seatedNo: 1,
      seatedAbstain: 1,
      yesPercentage: 50,
      noPercentage: 50,
    });
  });
  it('leaves every committee input unavailable for incomplete stored state', async () => {
    const { result } = await load({ ...stored(), complete: false });
    expect(result?.tallies.find((t) => t.body === 'committee')).toMatchObject({
      membersSeated: null,
      yesPercentage: null,
      noPercentage: null,
      threshold: null,
    });
  });
  it('uses stored no-confidence committee-update thresholds, never a guessed confidence', async () => {
    const f = setup();
    f.methods.getEpochParameters.mockImplementation((epoch) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 10,
        dvt_committee_no_confidence: 0.6,
        pvt_committee_no_confidence: 0.51,
        dvt_committee_normal: 0.67,
        pvt_committee_normal: 0.6,
      }),
    );
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const query = vi.fn((sql: string) =>
      Promise.resolve(
        sql === TALLY_ACTIONS_SQL
          ? [{ ...action('a', 12), governance_type: 'new_committee' }]
          : [
              {
                votes: [],
                committee_epochs: [
                  { ...stored(), confidence: 'no_confidence' },
                ],
              },
            ],
      ),
    );
    const result = (
      await loadGovernanceTallies({ query } as unknown as DataSource, f.chain, [
        'a',
      ])
    ).get('a');
    expect(result?.tallies.map((t) => t.threshold)).toEqual([60, 51]);
  });
});

describe('committee state read directly from the gateway', () => {
  afterEach(() => vi.unstubAllEnvs());
  const key = (prefix: string, header: number, fill: number) =>
    bech32.encode(
      prefix,
      bech32.toWords(Buffer.from([header, ...Array<number>(28).fill(fill)])),
      128,
    );
  const envelope = (data: unknown) => ({
    source: 'dbsync',
    epoch: 30,
    block_height: 1,
    slot: 1,
    updated_at: '2026-12-05T00:00:00Z',
    data,
  });
  // Member A rotated its hot key from 7 (epoch 10) to 8 (epoch 12); B is seated throughout.
  const committeeAt = (epoch: number) => ({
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
        hot_id: key('cc_hot', 0x02, epoch === 10 ? 7 : 8),
        hot_has_script: false,
      },
      {
        cold_id: key('cc_cold', 0x12, 2),
        cold_has_script: false,
        status: 'authorized',
        expiration_epoch: 99,
        hot_id: key('cc_hot', 0x02, 9),
        hot_has_script: false,
      },
    ],
  });
  it('tallies the committee from gateway state without reading the synced tables', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    vi.stubEnv('COMMITTEE_GATEWAY', 'true');
    const f = setup();
    // The stored vote keeps the provider's CIP-5 spelling of the old hot key.
    const oldVote = bech32.encode(
      'cc_hot',
      bech32.toWords(Buffer.from(Array<number>(28).fill(7))),
      128,
    );
    f.query.mockImplementation((sql) =>
      Promise.resolve(
        sql === TALLY_ACTIONS_SQL
          ? [action('a', 12)]
          : [
              {
                proposal_id: 'a',
                voter: oldVote,
                voter_role: 'constitutional_committee',
                vote: 'yes',
                voting_power_lovelace: null,
                vote_epoch: 10,
              },
            ],
      ),
    );
    const read = vi.fn(async (route: string, q?: { epoch: number }) =>
      route === 'tip'
        ? envelope({ network: 'preview' })
        : envelope(committeeAt(q.epoch)),
    );
    const chain = Object.assign(f.chain, {
      gatewayConfigured: true,
      readGatewayGovernance: read,
    });
    const result = (await loadGovernanceTallies(f.db, chain, ['a'])).get('a');
    expect(f.query.mock.calls.map(([sql]) => sql)).toEqual([
      TALLY_ACTIONS_SQL,
      TALLY_VOTES_SQL,
    ]);
    expect(result?.tallies.find((t) => t.body === 'committee')).toMatchObject({
      yes: 1,
      membersSeated: 2,
      yesPercentage: 50,
      threshold: (2 / 3) * 100,
      availability: [],
    });
  });
});
