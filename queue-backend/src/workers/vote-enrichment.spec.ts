import { describe, expect, it, vi } from 'vitest';
import { historicalVotePower } from './vote-power';
import { syncPoolMetadata } from './pool-metadata';
import { voteFixture } from './vote-chain.fixtures';
import { ProviderDeferred } from '../blockfrost/request-budget';
describe('vote enrichment sources', () => {
  const identity = voteFixture();
  it('uses the exact vote epoch, never current DRep delegation', async () => {
    const query = vi.fn().mockResolvedValue([{ amount: '12345678901234567' }]);
    expect(await historicalVotePower({ query }, identity, 5)).toBe(
      '12345678901234567',
    );
    expect(query.mock.calls[0][1][1]).toBe(5);
    expect(query.mock.calls[0][0]).toContain('drep_epoch_stake');
  });
  it('never invents zero for missing or inconsistent epoch stake', async () => {
    const query = vi.fn().mockResolvedValue([]);
    expect(await historicalVotePower({ query }, identity, 5)).toBeNull();
    query.mockResolvedValue([{ amount: '1' }, { amount: '2' }]);
    expect(await historicalVotePower({ query }, identity, 5)).toBeNull();
  });
  it('has no stake or queries for committee or an unknown epoch', async () => {
    const query = vi.fn();
    expect(
      await historicalVotePower(
        { query },
        { ...identity, voterRole: 'constitutional_committee' },
        5,
      ),
    ).toBeNull();
    expect(await historicalVotePower({ query }, identity, null)).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
  it('reads complete pool epoch snapshots including hex/bech32 aliases', async () => {
    const query = vi.fn().mockResolvedValue([{ amount: '9000000' }]);
    expect(
      await historicalVotePower(
        { query },
        { ...identity, voterRole: 'spo', voter: '11'.repeat(28) },
        9,
      ),
    ).toBe('9000000');
    expect(query.mock.calls[0][0]).toContain('e.complete');
    expect(query.mock.calls[0][1][0]).toHaveLength(2);
  });
  it('fetches pool name/ticker, caches empty names and respects freshness', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const getPoolMetadata = vi
      .fn()
      .mockResolvedValue({ name: ' Pool Name ', ticker: 'POOL' });
    await syncPoolMetadata({ query }, { getPoolMetadata }, 'pool');
    expect(query.mock.calls[1][1]).toEqual(['pool', 'Pool Name', 'POOL']);
    query.mockResolvedValue([{ fresh: true }]);
    await syncPoolMetadata({ query }, { getPoolMetadata }, 'pool');
    expect(getPoolMetadata).toHaveBeenCalledTimes(1);
  });
  it('quota deferral leaves old pool names intact', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const getPoolMetadata = vi
      .fn()
      .mockRejectedValue(
        new ProviderDeferred('test', 'quota', Date.now() + 1000),
      );
    await expect(
      syncPoolMetadata({ query }, { getPoolMetadata }, 'pool'),
    ).rejects.toBeInstanceOf(ProviderDeferred);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
