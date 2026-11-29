import { describe, expect, it, vi } from 'vitest';
import { voteFixture } from './vote-chain.fixtures';
import { VoteChainReader } from './vote-chain';

describe('vote transaction provenance', () => {
  it.each([false, true])(
    'reads the exact key/script voter anchor, timestamp and block epoch (%s)',
    async (script) => {
      const f = voteFixture(script);
      const chain = {
        getTransactionCbor: vi.fn().mockResolvedValue({ cbor: f.cbor }),
        getTransaction: vi.fn().mockResolvedValue({
          block_time: 1000,
          block: 'block',
          slot: 50,
          index: 2,
        }),
        getBlock: vi.fn().mockResolvedValue({ epoch: 4 }),
      };
      const reader = new VoteChainReader(chain);
      expect(await reader.read(f)).toMatchObject({
        anchorUrl: 'ipfs://vote-anchor',
        anchorHash: '33'.repeat(32),
        blockTime: new Date(1000000),
        voteEpoch: 4,
        blockSlot: '50',
        txIndex: 2,
        anchorFetched: true,
      });
      await reader.read(f);
      expect(chain.getTransactionCbor).toHaveBeenCalledTimes(1);
    },
  );
  it('repairs absent transaction time only from its matching containing block', async () => {
    const f = voteFixture();
    const chain = {
      getTransactionCbor: async () => ({ cbor: f.cbor }),
      getTransaction: async () => ({ slot: 50, index: 0, block: 'block' }),
      getBlock: vi
        .fn()
        .mockResolvedValue({ hash: 'block', slot: 50, time: 1234, epoch: 4 }),
    };
    expect(await new VoteChainReader(chain).read(f)).toMatchObject({
      blockTime: new Date(1234000),
      voteEpoch: 4,
    });
    for (const block of [
      { hash: 'other', slot: 50, time: 1234, epoch: 4 },
      { hash: 'block', slot: 51, time: 1234, epoch: 4 },
      { hash: 'block', slot: 50, time: -1, epoch: 4 },
    ]) {
      chain.getBlock.mockResolvedValue(block);
      expect(await new VoteChainReader(chain).read(f)).toMatchObject({
        blockTime: null,
        voteEpoch: null,
      });
    }
  });
  it('keeps an absent anchor and unknown chain date/epoch null', async () => {
    const f = voteFixture(false, false);
    const chain = {
      getTransactionCbor: vi.fn().mockResolvedValue({ cbor: f.cbor }),
      getTransaction: vi.fn().mockResolvedValue({ slot: 50, index: 0 }),
      getBlock: vi.fn(),
    };
    expect(await new VoteChainReader(chain).read(f)).toMatchObject({
      anchorUrl: null,
      anchorHash: null,
      blockTime: null,
      voteEpoch: null,
    });
    expect(chain.getBlock).not.toHaveBeenCalled();
  });
  it('rejects mismatched transaction, action and vote rather than borrowing an anchor', async () => {
    const f = voteFixture();
    const reader = new VoteChainReader({
      getTransactionCbor: () => Promise.resolve({ cbor: f.cbor }),
      getTransaction: () => Promise.resolve({ slot: 50, index: 0 }),
      getBlock: vi.fn(),
    });
    await expect(
      reader.read({ ...f, txHash: 'ff'.repeat(32) }),
    ).rejects.toThrow();
    await expect(reader.read({ ...f, proposalIndex: 4 })).rejects.toThrow();
    await expect(reader.read({ ...f, vote: 'no' })).rejects.toThrow();
  });
  it('propagates provider failure without storing a false no-rationale result', async () => {
    const f = voteFixture();
    const error = new Error('deferred');
    const reader = new VoteChainReader({
      getTransactionCbor: vi.fn().mockRejectedValue(error),
      getTransaction: vi.fn().mockResolvedValue({}),
      getBlock: vi.fn(),
    });
    await expect(reader.read(f)).rejects.toBe(error);
  });
});
