import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { Cip179ChainSource } from './chain-source';
import { Cip179IndexWorker } from './cip179-index.worker';

function worker(env: Record<string, string>, query = vi.fn()) {
  const runner = {
    connect: vi.fn(),
    release: vi.fn(),
    query,
    startTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  };
  const db = { createQueryRunner: () => runner };
  const config = new ConfigService(env);
  const w = new Cip179IndexWorker(
    db as never,
    new Cip179ChainSource(config),
    config,
    {} as never,
    {} as never,
  );
  return { w, runner };
}
const source = {
  CIP179_INDEX_ENABLED: 'true',
  CARDANO_NETWORK: 'preview',
  VOTER_HISTORY_NETWORK: 'preview',
  VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
  VOTER_HISTORY_DBSYNC_URL: 'postgres://reader@db-sync/cexplorer',
};

describe('CIP-179 index worker', () => {
  it('does nothing until enabled', async () => {
    const { w, runner } = worker({});
    expect(await w.process()).toEqual({ status: 'disabled' });
    expect(runner.connect).not.toHaveBeenCalled();
  });

  it('skips when db-sync is not configured for the network', async () => {
    const { w } = worker({ ...source, VOTER_HISTORY_NETWORK: 'mainnet' });
    expect(await w.process()).toEqual({ status: 'source_not_configured' });
  });

  it('leaves a run to the instance holding the lock', async () => {
    const { w, runner } = worker(
      source,
      vi.fn().mockResolvedValue([{ locked: false }]),
    );
    expect(await w.process()).toEqual({ status: 'busy' });
    expect(runner.release).toHaveBeenCalled();
  });

  it('fails without exposing driver details and releases the lock', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ locked: true }])
      .mockRejectedValueOnce(
        new Error('connect ECONNREFUSED postgres://secret'),
      )
      .mockResolvedValue([]);
    const { w, runner } = worker(source, query);
    // The indexer's first read goes to db-sync; stub the chain so it reaches the web DB.
    vi.spyOn(Cip179ChainSource.prototype, 'chain').mockReturnValue({
      tip: () =>
        Promise.resolve({
          blockHash: '00'.repeat(32),
          slot: 1n,
          epoch: 1,
          maxTxId: 1n,
        }),
    } as never);
    await expect(w.process()).rejects.toThrow(/^CIP-179 index run failed$/);
    expect(runner.rollbackTransaction).toHaveBeenCalled();
    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenLastCalledWith(
      "SELECT pg_advisory_unlock(hashtext('cip179-index'))",
    );
    expect(runner.release).toHaveBeenCalled();
  });
});
