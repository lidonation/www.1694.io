import { describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { PoolStakeHistory } from '../governance/pool-stake-history';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { PoolStakeSync, POOL_BACKFILL_EPOCHS_SQL } from './pool-stake-sync';
vi.mock('../blockfrost/sync-run', () => ({
  batchDatabase: (db: unknown) => db,
}));
vi.mock('../governance/pool-stake-history', () => ({
  PoolStakeHistory: class {},
  replaceStakeEpoch: vi.fn(),
}));
import { replaceStakeEpoch } from '../governance/pool-stake-history';
describe('bounded pool stake backfill', () => {
  it('does no work when disabled and uses the current chain epoch when enabled', async () => {
    const source = {
      isConfigured: vi.fn(() => false),
      read: vi
        .fn<(epoch: number) => Promise<{ epoch: number }>>()
        .mockResolvedValue({ epoch: 12 }),
    };
    const query = vi
      .fn()
      .mockResolvedValue([{ epoch_no: 12 }, { epoch_no: 13 }]);
    const db = { query } as unknown as DataSource;
    const worker = new PoolStakeSync(source as unknown as PoolStakeHistory, db);
    await worker.sync(20);
    expect(query).not.toHaveBeenCalled();
    source.isConfigured.mockReturnValue(true);
    await worker.sync(20);
    expect(query).toHaveBeenCalledWith(POOL_BACKFILL_EPOCHS_SQL, [20]);
    expect(source.read.mock.calls.map(([e]) => e)).toEqual([12, 13]);
    expect(replaceStakeEpoch).toHaveBeenCalledWith(db, { epoch: 12 });
  });
  it.each([
    new Error('short page'),
    new ProviderDeferred(
      'pool-history',
      'authentication',
      Date.now() + 3600000,
    ),
  ])(
    'keeps the stake batch alive and stops at the first failed epoch %#',
    async (failure) => {
      vi.mocked(replaceStakeEpoch).mockClear();
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const source = {
        isConfigured: () => true,
        read: vi
          .fn()
          .mockResolvedValueOnce({ epoch: 12 })
          .mockRejectedValueOnce(failure),
      };
      const query = vi
        .fn()
        .mockResolvedValue([
          { epoch_no: 12 },
          { epoch_no: 13 },
          { epoch_no: 14 },
        ]);
      await expect(
        new PoolStakeSync(
          source as unknown as PoolStakeHistory,
          { query } as unknown as DataSource,
        ).sync(20),
      ).resolves.toBeUndefined();
      expect(vi.mocked(replaceStakeEpoch).mock.calls).toEqual([
        [{ query }, { epoch: 12 }],
      ]);
      expect(source.read).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('epoch 13'));
      warn.mockRestore();
    },
  );
  it('still fails the batch for an invalid chain epoch', async () => {
    const source = { isConfigured: () => true, read: vi.fn() };
    await expect(
      new PoolStakeSync(
        source as unknown as PoolStakeHistory,
        { query: vi.fn() } as unknown as DataSource,
      ).sync(-1),
    ).rejects.toThrow('Invalid chain epoch');
  });
  it('waits out a source deferral before querying again', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const source = {
      isConfigured: () => true,
      read: vi
        .fn()
        .mockRejectedValue(
          new ProviderDeferred('pool-history', 'throttle', Date.now() + 60000),
        ),
    };
    const query = vi.fn().mockResolvedValue([{ epoch_no: 12 }]);
    const worker = new PoolStakeSync(
      source as unknown as PoolStakeHistory,
      { query } as unknown as DataSource,
    );
    await worker.sync(20);
    await worker.sync(20);
    expect(query).toHaveBeenCalledTimes(1);
    expect(source.read).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
