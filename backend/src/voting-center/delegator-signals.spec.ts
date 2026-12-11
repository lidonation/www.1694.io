import { describe, expect, it, vi } from 'vitest';
import { verifySignalSnapshot } from './delegator-signals';

const cursorHash = 'bb'.repeat(32);
const cursor = { slot: '1000', block_hash: cursorHash };

function chain({ tip = 1100, at = 1000 } = {}) {
  return {
    getLatestBlock: vi
      .fn()
      .mockResolvedValue({ hash: 'cc'.repeat(32), slot: tip, epoch: 7 }),
    getBlock: vi
      .fn()
      .mockResolvedValue({ hash: cursorHash, slot: at, epoch: 7 }),
  };
}

describe('verifySignalSnapshot', () => {
  it('returns the gateway tip when the cursor block is canonical and recent', async () => {
    const gateway = chain();
    await expect(
      verifySignalSnapshot(gateway, cursor, [{ slot: '990' }]),
    ).resolves.toEqual({ hash: 'cc'.repeat(32), slot: '1100', epoch: 7 });
    expect(gateway.getBlock).toHaveBeenCalledWith(cursorHash);
  });

  it('rejects a cursor the gateway no longer has on its chain', async () => {
    const gateway = chain();
    gateway.getBlock.mockRejectedValue(new Error('Not Found'));
    await expect(verifySignalSnapshot(gateway, cursor, [])).rejects.toThrow();
  });

  it('rejects a cursor whose block sits at another slot', async () => {
    await expect(
      verifySignalSnapshot(chain({ at: 1001 }), cursor, []),
    ).rejects.toThrow('CIP-179 index is stale');
  });

  it('rejects an index too far behind the tip, or ahead of it', async () => {
    await expect(
      verifySignalSnapshot(chain({ tip: 2201 }), cursor, []),
    ).rejects.toThrow('CIP-179 index is stale');
    await expect(
      verifySignalSnapshot(chain({ tip: 999 }), cursor, []),
    ).rejects.toThrow('CIP-179 index is stale');
  });

  it('rejects an answer ahead of the cursor', async () => {
    await expect(
      verifySignalSnapshot(chain(), cursor, [{ slot: '1001' }]),
    ).rejects.toThrow('ahead of the CIP-179 cursor');
  });

  it('refuses a malformed cursor hash without asking the gateway', async () => {
    const gateway = chain();
    await expect(
      verifySignalSnapshot(gateway, { slot: '1000', block_hash: '../x' }, []),
    ).rejects.toThrow();
    expect(gateway.getBlock).not.toHaveBeenCalled();
  });
});
