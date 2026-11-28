import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetProfileMetricsCache } from './profile-metrics';
import {
  loadGovernanceTallies,
  TALLY_ACTIONS_SQL,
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
  const query = vi.fn((sql: string, params: string[][]) =>
    Promise.resolve(
      sql === TALLY_ACTIONS_SQL
        ? [action('a', 12), action('b', 12), action('open', null)].filter((a) =>
            params[0].includes(a.id),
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
    getEpochParameters: vi.fn((epoch: number) =>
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
