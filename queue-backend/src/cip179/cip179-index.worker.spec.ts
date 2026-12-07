import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cip179ChainSource } from './chain-source';
import { Cip179IndexWorker } from './cip179-index.worker';
import { Cip179Indexer } from './indexer';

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
  afterEach(() => vi.restoreAllMocks());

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
        Object.assign(new Error('permission denied postgres://secret'), {
          code: '42501',
        }),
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
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    await expect(w.process()).rejects.toThrow(/^CIP-179 index run failed$/);
    expect(logged).toHaveBeenCalledWith('CIP-179 index run failed (42501)');
    expect(runner.rollbackTransaction).toHaveBeenCalled();
    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenLastCalledWith(
      "SELECT pg_advisory_unlock(hashtext('cip179-index'))",
    );
    expect(runner.release).toHaveBeenCalled();
  });

  it('fetches external survey documents only after the run commits', async () => {
    const { w, runner } = worker(
      source,
      vi.fn().mockResolvedValue([{ locked: true }]),
    );
    vi.spyOn(Cip179ChainSource.prototype, 'chain').mockReturnValue({} as never);
    const run = vi.spyOn(Cip179Indexer.prototype, 'run').mockResolvedValue({
      status: 'indexed',
      rows: 0,
      rolledBackBlocks: 0,
      recomputed: 0,
      finalized: 0,
      caughtUp: true,
    });
    const fetch = vi
      .spyOn(Cip179Indexer.prototype, 'fetchContents')
      .mockResolvedValue(0);
    await w.process();
    expect(run).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledOnce();
    expect(runner.commitTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      fetch.mock.invocationCallOrder[0],
    );
  });
});
