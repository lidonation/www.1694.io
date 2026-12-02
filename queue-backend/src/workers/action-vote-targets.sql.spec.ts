import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalVote } from '../entities/governance/proposal-vote.entity';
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
const url = process.env.ACTION_VOTES_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'incremental all-action vote targets on PostgreSQL',
  () => {
    let db: DataSource;
    beforeAll(async () => {
      db = await new DataSource({
        type: 'postgres',
        url,
        entities: [Proposal, ProposalMetadata, ProposalVote],
        synchronize: true,
      }).initialize();
      await db.query(
        'CREATE TABLE sync_state(key text PRIMARY KEY,last_processed_id bigint,updated_at timestamptz)',
      );
      for (const [id, closed] of [
        ['closed', 5],
        ['open', null],
      ] as const) {
        await db.getRepository(Proposal).insert({
          id,
          txHash: id,
          certIndex: 0,
          governanceType: 'info_action',
          ratifiedEpoch: closed,
        });
        await db
          .getRepository(ProposalMetadata)
          .insert({ proposalId: id, anchorCheck: 'match', version: 'v2' });
      }
    });
    afterAll(async () => {
      if (db?.isInitialized) {
        await db.query('DROP TABLE sync_state');
        await db.dropDatabase();
        await db.destroy();
      }
    });
    it('reads actions even with complete metadata and no votes, then skips a fully scanned terminal action', async () => {
      const chain = {
        getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 9 }),
        getProposalVotes: vi.fn().mockResolvedValue([]),
        getProposalMetadata: vi.fn(),
      };
      const worker = new GovernanceSyncWorker(
        chain as unknown as BlockfrostService,
        {} as HttpService,
        db,
      );
      const job = {
        id: 'targets',
        data: { syncOnly: 'metadata-votes' },
      } as unknown as Parameters<typeof worker.process>[0];
      await worker.process(job);
      expect(chain.getProposalVotes).toHaveBeenCalledTimes(2);
      expect(chain.getProposalMetadata).not.toHaveBeenCalled();
      expect(
        await db.query(
          "SELECT key FROM sync_state WHERE key='action-votes:complete:closed'",
        ),
      ).toHaveLength(1);
      await worker.process(job);
      expect(chain.getProposalVotes).toHaveBeenCalledTimes(3);
      expect(chain.getProposalVotes).toHaveBeenLastCalledWith(
        'open',
        0,
        1,
        100,
        'asc',
      );
    });
  },
);
