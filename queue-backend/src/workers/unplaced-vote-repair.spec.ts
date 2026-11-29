import { describe, expect, it, vi } from 'vitest';
import { QueryFailedError, type DataSource } from 'typeorm';
import type { VoteChainReader } from './vote-chain';
import { repairUnplacedVotes } from './unplaced-vote-repair';
import { ProviderDeferred } from '../blockfrost/request-budget';
vi.mock('../blockfrost/sync-run', () => ({
  batchDatabase: (db: unknown) => db,
  targets: (_k: string, f: () => Promise<unknown>) => f(),
  syncItem: (_k: string, f: () => Promise<unknown>) => f(),
}));
vi.mock('./vote-chain', () => ({
  persistChainVote: vi.fn().mockResolvedValue(true),
}));
import { persistChainVote } from './vote-chain';
const vote = {
  id: '5',
  proposal_id: 'p',
  tx_hash: 'tx',
  cert_index: 0,
  voter: 'drep',
  vote: 'yes',
  proposal_tx_hash: 'p-tx',
  proposal_index: 0,
};
describe('residual unplaced vote repair', () => {
  it('reuses canonical persistence and pages independently of current provider listings', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([vote])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    await repairUnplacedVotes(
      { query } as unknown as DataSource,
      {} as VoteChainReader,
    );
    expect(persistChainVote).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'p',
      expect.objectContaining({ txHash: 'tx', proposalTxHash: 'p-tx' }),
    );
    expect(query.mock.calls[2][1]).toEqual(['5']);
  });
  it('counts a vote left unplaced instead of stalling the run', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([vote])
      .mockResolvedValueOnce([{ id: '5' }])
      .mockResolvedValueOnce([]);
    await expect(
      repairUnplacedVotes(
        { query } as unknown as DataSource,
        {} as VoteChainReader,
      ),
    ).resolves.toBe(1);
    expect(query.mock.calls[2][1]).toEqual(['5']);
  });
  it('keeps an orphaned vote unplaced rather than inventing proposal provenance', async () => {
    vi.mocked(persistChainVote).mockClear();
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        { ...vote, proposal_tx_hash: null, proposal_index: null },
      ])
      .mockResolvedValueOnce([]);
    await expect(
      repairUnplacedVotes(
        { query } as unknown as DataSource,
        {} as VoteChainReader,
      ),
    ).resolves.toBe(1);
    expect(persistChainVote).not.toHaveBeenCalled();
  });
  it('counts an unreadable chain vote and continues with later rows', async () => {
    vi.mocked(persistChainVote)
      .mockClear()
      .mockRejectedValueOnce(new Error('Vote chain position unavailable'));
    const query = vi
      .fn()
      .mockResolvedValueOnce([vote, { ...vote, id: '6' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    await expect(
      repairUnplacedVotes(
        { query } as unknown as DataSource,
        {} as VoteChainReader,
      ),
    ).resolves.toBe(1);
    expect(persistChainVote).toHaveBeenCalledTimes(2);
  });
  it.each([
    new ProviderDeferred('vote-history', 'budget', Date.now() + 1000),
    new QueryFailedError('UPDATE', [], new Error('db down')),
  ])(
    'keeps budget deferral and database failures fatal to the run',
    async (error) => {
      vi.mocked(persistChainVote).mockRejectedValueOnce(error);
      const query = vi.fn().mockResolvedValueOnce([vote]);
      await expect(
        repairUnplacedVotes(
          { query } as unknown as DataSource,
          {} as VoteChainReader,
        ),
      ).rejects.toBe(error);
    },
  );
});
