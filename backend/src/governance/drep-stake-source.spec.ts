import { afterEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { loadStakeEpochs, STAKE_EPOCHS_SQL } from './stake-epoch-source';
import {
  loadGovernanceTallies,
  TALLY_ACTIONS_SQL,
  TALLY_VOTES_SQL,
} from './governance-tally-source';
import { resetProfileMetricsCache } from './profile-metrics';
const legacy = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));
const modern = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), Buffer.alloc(28, 1)])),
);
const other = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 2)));
const inactive = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 3)));
const rows = (epoch = 12) =>
  [
    { voter: modern, amount_lovelace: '60', active: true },
    { voter: other, amount_lovelace: '20', active: true },
    { voter: inactive, amount_lovelace: '999', active: false },
    { voter: 'drep_always_abstain', amount_lovelace: '1000', active: true },
    { voter: 'drep_always_no_confidence', amount_lovelace: '20', active: true },
  ].map((m) => ({
    ...m,
    body: 'drep',
    epoch_no: epoch,
    expected_members: 5,
    default_vote: 'none',
    network: 'preview',
    expected_total_lovelace: '2099',
    source: 'fixture',
  }));
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
function enable() {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
  vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'preview');
}
describe('strict DRep snapshot reader and tally integration', () => {
  it.each([
    'missing provenance',
    'wrong total',
    'missing option',
    'invalid activity',
    'wrong network',
    'empty',
  ])('refuses %s instead of publishing plausible percentages', async (kind) => {
    enable();
    let r = rows();
    if (kind === 'missing provenance') Reflect.set(r[0], 'network', null);
    if (kind === 'wrong total')
      r = r.map((m) => ({ ...m, expected_total_lovelace: '1' }));
    if (kind === 'missing option')
      r = r.slice(0, -1).map((m) => ({
        ...m,
        expected_members: 4,
        expected_total_lovelace: '2079',
      }));
    if (kind === 'invalid activity') Reflect.set(r[0], 'active', null);
    if (kind === 'wrong network')
      r = r.map((m) => ({ ...m, network: 'mainnet' }));
    if (kind === 'empty') r = [];
    const db = { query: vi.fn().mockResolvedValue(r) } as unknown as DataSource;
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
  });
  it('requires network and mainnet sign-off and never reuses cached data across gate changes', async () => {
    enable();
    const query = vi.fn().mockResolvedValue(rows());
    const db = { query } as unknown as DataSource;
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toHaveLength(5);
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'mainnet');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
    vi.stubEnv('DREP_EPOCH_SEMANTICS', 'closing_epoch');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
    query.mockResolvedValue(rows().map((m) => ({ ...m, network: 'mainnet' })));
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toHaveLength(5);
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', '');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
  });
  it('uses the chain tip only for open actions and never substitutes rolling stake for a missing epoch', async () => {
    enable();
    const action = (id: string, epoch: number | null) => ({
      id,
      governance_type: 'new_constitution',
      ratified_epoch: epoch,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: null,
      expiration_epoch: 40,
    });
    const query = vi.fn((sql: string) => {
      if (sql === TALLY_ACTIONS_SQL)
        return Promise.resolve([action('closed', 12), action('open', null)]);
      if (sql === TALLY_VOTES_SQL)
        return Promise.resolve(
          ['closed', 'open'].map((id) => ({
            proposal_id: id,
            voter: legacy,
            voter_role: 'drep',
            vote: 'yes',
            voting_power_lovelace: '999999',
            epoch_stake_lovelace: '999999',
            vote_epoch: 10,
          })),
        );
      if (sql === STAKE_EPOCHS_SQL) return Promise.resolve(rows(12));
      return Promise.resolve([]);
    });
    const chain = {
      readGatewayGovernance: () =>
        Promise.resolve({
          source: 'dbsync',
          epoch: 30,
          block_height: 1,
          slot: 1,
          updated_at: '2026-01-01T00:00:00Z',
          data: { network: 'preview' },
          next_cursor: null,
        }),
      getEpochParameters: (epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: 10,
          dvt_update_to_constitution: 0.75,
        }),
    } as unknown as BlockfrostService;
    const result = await loadGovernanceTallies(
      { query } as unknown as DataSource,
      chain,
      ['closed', 'open'],
    );
    expect(result.get('closed')).toMatchObject({
      evaluationEpoch: 12,
      tallyState: 'final',
    });
    expect(
      result.get('closed')?.tallies.find((t) => t.body === 'drep')
        ?.yesPercentage,
    ).toBe(60);
    expect(result.get('open')).toMatchObject({
      evaluationEpoch: 30,
      tallyState: 'open',
    });
    expect(
      result.get('open')?.tallies.find((t) => t.body === 'drep'),
    ).toMatchObject({ yesPercentage: null, noPercentage: null });
    expect(query).toHaveBeenCalledWith(STAKE_EPOCHS_SQL, [
      ['drep', 'spo'],
      [12, 30],
    ]);
  });
  it('batches twenty actions over two epochs, applies automatic/inactive/nonvoter rules and keeps closed results stable', async () => {
    enable();
    const actions = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      governance_type: i === 0 ? 'no_confidence' : 'new_constitution',
      ratified_epoch: i < 10 ? 12 : 13,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: null,
      expiration_epoch: 30,
      governance_description: null,
    }));
    const query = vi.fn((sql: string) => {
      if (sql === TALLY_ACTIONS_SQL) return Promise.resolve(actions);
      if (sql === TALLY_VOTES_SQL)
        return Promise.resolve(
          actions.map((a) => ({
            proposal_id: a.id,
            voter: legacy,
            voter_role: 'drep',
            vote: 'yes',
            voting_power_lovelace: null,
          })),
        );
      if (sql === STAKE_EPOCHS_SQL)
        return Promise.resolve([...rows(12), ...rows(13)]);
      return Promise.resolve([]);
    });
    const db = { query } as unknown as DataSource;
    const chain = {
      getEpochParameters: (epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: 10,
          dvt_motion_no_confidence: 0.67,
          dvt_update_to_constitution: 0.75,
        }),
    } as unknown as BlockfrostService;
    const ids = actions.map((a) => a.id);
    const first = await loadGovernanceTallies(db, chain, ids);
    expect(query).toHaveBeenCalledTimes(3);
    expect(
      first.get('0')?.tallies.find((t) => t.body === 'drep'),
    ).toMatchObject({ yesPercentage: 80, noPercentage: 20 });
    expect(
      first.get('1')?.tallies.find((t) => t.body === 'drep'),
    ).toMatchObject({ yesPercentage: 60, noPercentage: 40 });
    expect(
      first.get('1')?.tallies.find((t) => t.body === 'drep')?.availability,
    ).not.toContain('complete_stake_distribution_unavailable');
    const second = await loadGovernanceTallies(db, chain, ids);
    expect(second).toEqual(first);
    expect(query).toHaveBeenCalledTimes(5);
    expect(
      query.mock.calls.filter(([sql]) => sql === STAKE_EPOCHS_SQL),
    ).toHaveLength(1);
  });
});
