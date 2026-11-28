import { describe, expect, it, vi } from 'vitest';
vi.mock('../blockfrost/sync-run', () => ({
  batchDatabase: (db: unknown) => db,
  runBatch: (
    _db: unknown,
    _job: unknown,
    _token: unknown,
    work: () => Promise<unknown>,
  ) => work(),
  targets: (_key: string, work: () => Promise<unknown>) => work(),
  syncItem: (_key: string, work: () => Promise<unknown>) => work(),
  multiDaySnapshot: () => false,
}));
import { GovernanceSyncWorker } from './governance-sync.worker';
import { DrepVotesSyncWorker } from './drep-votes-sync.worker';
import { voteFixture } from './vote-chain.fixtures';
import { UPSERT_CHAIN_VOTE_SQL } from './vote-chain';

for (const path of ['governance', 'per-drep'] as const) {
  describe(`${path} vote sync`, () => {
    it('backfills an existing dated vote with its on-chain anchor and epoch', async () => {
      const f = voteFixture();
      const vote = {
        tx_hash: f.txHash,
        cert_index: f.certIndex,
        proposal_id: 'action',
        proposal_tx_hash: f.proposalTxHash,
        proposal_cert_index: f.proposalIndex,
        voter: f.voter,
        voter_role: 'drep',
        vote: f.vote,
      };
      const chain = {
        getDRepVotes: vi.fn().mockResolvedValue([vote]),
        getProposalVotes: vi.fn().mockResolvedValue([vote]),
        getProposalMetadata: vi.fn().mockResolvedValue({
          json_metadata: { body: { title: 'not vote rationale' } },
        }),
        getTransactionCbor: vi.fn().mockResolvedValue({ cbor: f.cbor }),
        getTransaction: vi.fn().mockResolvedValue({
          block_time: 1000,
          block: 'block',
          slot: 50,
          index: 2,
        }),
        getBlock: vi.fn().mockResolvedValue({ epoch: 4 }),
        getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 4 }),
      };
      const votesRepo = {
        findOne: vi
          .fn()
          .mockResolvedValue({ blockTime: new Date(), anchorFetched: false }),
        count: vi.fn().mockResolvedValue(1),
      };
      const builder: Record<string, any> = {};
      for (const key of ['leftJoin', 'where', 'orWhere', 'limit', 'orderBy'])
        builder[key] = vi.fn().mockReturnValue(builder);
      builder.getMany = vi.fn().mockResolvedValue([
        {
          id: 'action',
          txHash: f.proposalTxHash,
          certIndex: f.proposalIndex,
        },
      ]);
      const db = {
        query: vi.fn().mockResolvedValue([]),
        getRepository: vi.fn((entity: { name: string }) => {
          if (entity.name === 'Drep')
            return {
              find: vi.fn().mockResolvedValue([{ drepId: f.voter }]),
              update: vi.fn(),
            };
          if (entity.name === 'Proposal')
            return { createQueryBuilder: () => builder };
          if (entity.name === 'ProposalMetadata') return { upsert: vi.fn() };
          return votesRepo;
        }),
      };
      const worker =
        path === 'governance'
          ? new GovernanceSyncWorker(chain as any, {} as any, db as any)
          : new DrepVotesSyncWorker(chain as any, db as any);
      await worker.process({
        id: 'test',
        data: { syncOnly: 'metadata-votes' },
      } as any);
      expect(db.query).toHaveBeenCalledWith(UPSERT_CHAIN_VOTE_SQL, [
        'action',
        f.txHash,
        f.certIndex,
        f.voter,
        'yes',
        new Date(1000000),
        4,
        '50',
        2,
        'ipfs://vote-anchor',
        '33'.repeat(32),
        null,
      ]);
      expect(chain.getTransactionCbor).toHaveBeenCalledTimes(1);
    });
  });
}
