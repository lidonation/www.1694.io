import { afterEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  loadStakeEpochs,
  STAKE_EPOCHS_SQL,
  poolVoterId,
} from './stake-epoch-source';
const pool = bech32.encode(
  'pool',
  bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
);
const row = (epoch = 12, body = 'spo') => ({
  body,
  epoch_no: epoch,
  expected_members: 1,
  voter: body === 'spo' ? pool : 'drep_always_abstain',
  amount_lovelace: '12345678901234567',
  active: true,
  default_vote: 'none',
});
const setup = (rows: unknown[] = [row()]) => {
  const query = vi
    .fn<(sql: string, args: unknown[]) => Promise<unknown[]>>()
    .mockResolvedValue(rows);
  return { db: { query } as unknown as DataSource, query };
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('shared complete stake epoch loader', () => {
  it('has no new I/O until the explicit activation gate is enabled', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'false');
    const { db, query } = setup();
    expect(await loadStakeEpochs(db, [12])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
  });
  it('batches both stake bodies and distinct epochs, coalesces concurrent requests and caches only per DataSource', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const { db, query } = setup([row(), row(12, 'drep'), row(13)]);
    const [a, b] = await Promise.all([
      loadStakeEpochs(db, [12, 13, 12]),
      loadStakeEpochs(db, [12]),
    ]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(STAKE_EPOCHS_SQL, [
      ['drep', 'spo'],
      [12, 13],
    ]);
    expect(a.get(12)?.poolDistribution).toEqual([
      { voter: pool, stakeLovelace: '12345678901234567', active: true },
    ]);
    expect(b.get(12)?.drepDistribution?.[0].voter).toBe('drep_always_abstain');
    await loadStakeEpochs(db, [12]);
    expect(query).toHaveBeenCalledTimes(1);
    const other = setup();
    await loadStakeEpochs(other.db, [12]);
    expect(other.query).toHaveBeenCalledTimes(1);
  });
  it.each(
    [
      [{ ...row(), expected_members: 2 }],
      [{ ...row(), default_vote: null }],
      [{ ...row(), amount_lovelace: '-1' }],
      [{ ...row(), amount_lovelace: '45000000000000001' }],
      [{ ...row(), active: null }],
      [row(), row()],
      [{ ...row(), voter: 'invalid-pool' }],
      [{ ...row(), epoch_no: 13 }],
    ].map((rows) => ({ rows })),
  )('refuses partial or corrupt evidence %#', async ({ rows }) => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const { db } = setup(rows);
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.poolDistribution,
    ).toBeNull();
  });
  it('retries missing/failed reads and expires successful snapshots rather than mixing epochs', async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { db, query } = setup();
    query.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.poolDistribution,
    ).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('offline'));
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.poolDistribution,
    ).toBeNull();
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.poolDistribution,
    ).toHaveLength(1);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60001);
    await loadStakeEpochs(db, [12]);
    expect(query).toHaveBeenCalledTimes(4);
  });
  it('normalizes pool key hashes and bech32 to the same identity without accepting other credentials', () => {
    expect(poolVoterId('ab'.repeat(28))).toBe(pool);
    expect(poolVoterId(pool)).toBe(pool);
    expect(
      poolVoterId(bech32.encode('drep', bech32.toWords(Buffer.alloc(28)))),
    ).toBeNull();
    expect(poolVoterId('bad')).toBeNull();
  });
});
