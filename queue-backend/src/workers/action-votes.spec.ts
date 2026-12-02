import { describe, it, expect } from 'vitest';
import { bodyVoteFixture } from './action-votes.fixtures';
import { VoteChainReader } from './vote-chain';

describe('all-body vote provenance', () => {
  it.each(['spo', 'constitutional_committee'] as const)(
    'verifies %s identity, anchor, epoch and date',
    async (role) => {
      const f = bodyVoteFixture(role);
      const reader = new VoteChainReader({
        getTransactionCbor: async () => ({ cbor: f.cbor }),
        getTransaction: async () => ({
          block_time: 1000,
          block: 'block',
          slot: 30,
          index: 2,
        }),
        getBlock: async () => ({ epoch: 5 }),
      });
      expect(await reader.read(f)).toMatchObject({
        anchorUrl: 'ipfs://rationale',
        voteEpoch: 5,
        blockTime: new Date(1000000),
        blockSlot: '30',
      });
      await expect(reader.read({ ...f, vote: 'yes' })).rejects.toThrow();
    },
  );
});
