import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { describe, expect, it, vi } from 'vitest';
import { getVoteFreshness } from './vote-freshness';
describe('vote record freshness', () => {
  it('uses only the completed vote sync, coalesces requests, and returns raw stale epochs', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValue([{ updated_at: '2026-01-01', epoch: '12' }]),
    };
    const chain = { getLatestBlock: vi.fn().mockResolvedValue({ epoch: 20 }) };
    const [a, b] = await Promise.all([
      getVoteFreshness(
        db as unknown as DataSource,
        chain as unknown as BlockfrostService,
      ),
      getVoteFreshness(
        db as unknown as DataSource,
        chain as unknown as BlockfrostService,
      ),
    ]);
    expect(a).toEqual({
      updatedAt: '2026-01-01T00:00:00.000Z',
      epoch: 12,
      chainEpoch: 20,
    });
    expect(b).toEqual(a);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(chain.getLatestBlock).toHaveBeenCalledTimes(1);
  });
  it('preserves unknown provenance and a failed chain lookup without guessing from the clock', async () => {
    expect(
      await getVoteFreshness(
        { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource,
        {
          getLatestBlock: vi.fn().mockRejectedValue(new Error('offline')),
        } as unknown as BlockfrostService,
      ),
    ).toEqual({ updatedAt: null, epoch: null, chainEpoch: null });
  });
});
