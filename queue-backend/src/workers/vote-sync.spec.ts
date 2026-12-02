import { bodyVoteFixture } from './action-votes.fixtures';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { DataSource } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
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

async function runSync(
  path: 'governance' | 'per-drep',
  stored: Record<string, unknown>[] = [],
  residual: Record<string, unknown>[] = [],
  role: 'drep' | 'spo' | 'constitutional_committee' = 'drep',
) {
  const f = role === 'drep' ? voteFixture() : bodyVoteFixture(role);
  const vote = {
    tx_hash: f.txHash,
    cert_index: f.certIndex,
    proposal_id: 'action',
    proposal_tx_hash: f.proposalTxHash,
    proposal_cert_index: f.proposalIndex,
    voter: f.voter,
    voter_role: role,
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
    getPoolMetadata: vi
      .fn()
      .mockResolvedValue({ name: 'Pool name', ticker: 'POOL' }),
  };
  const votesRepo = {
    findOne: vi
      .fn()
      .mockResolvedValue({ blockTime: new Date(), anchorFetched: false }),
    count: vi.fn().mockResolvedValue(1),
  };
  const builder = {
    leftJoin: vi.fn(),
    leftJoinAndMapOne: vi.fn(),
    where: vi.fn(),
    orWhere: vi.fn(),
    limit: vi.fn(),
    orderBy: vi.fn(),
    getMany: vi.fn(),
  };
  for (const key of [
    'leftJoin',
    'leftJoinAndMapOne',
    'where',
    'orWhere',
    'limit',
    'orderBy',
  ] as const)
    builder[key] = vi.fn().mockReturnValue(builder);
  builder.getMany = vi.fn().mockResolvedValue([
    {
      id: 'action',
      txHash: f.proposalTxHash,
      certIndex: f.proposalIndex,
    },
  ]);
  const db = {
    query: vi.fn((sql: string, params?: unknown[]) =>
      Promise.resolve(
        sql.includes('FOR UPDATE')
          ? stored
          : sql.includes('LEFT JOIN proposals') && params?.[0] === '0'
            ? residual
            : [],
      ),
    ),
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
      ? new GovernanceSyncWorker(
          chain as unknown as BlockfrostService,
          {} as HttpService,
          db as unknown as DataSource,
        )
      : new DrepVotesSyncWorker(
          chain as unknown as BlockfrostService,
          db as unknown as DataSource,
        );
  await worker.process({
    id: 'test',
    data: { syncOnly: 'metadata-votes' },
  } as unknown as Parameters<typeof worker.process>[0]);
  return { f, chain, db };
}

for (const path of ['governance', 'per-drep'] as const) {
  describe(`${path} vote sync`, () => {
    it('backfills an existing dated vote with its on-chain anchor and epoch', async () => {
      const { f, chain, db } = await runSync(path);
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
        'drep',
      ]);
      expect(chain.getTransactionCbor).toHaveBeenCalledTimes(1);
    });

    it('skips provider reads for a stored vote that already has chain provenance', async () => {
      const f = voteFixture();
      const { chain, db } = await runSync(path, [
        {
          tx_hash: f.txHash,
          cert_index: f.certIndex,
          vote: 'yes',
          voting_power_lovelace: null,
          legacy: false,
          complete: true,
        },
      ]);
      expect(chain.getTransactionCbor).not.toHaveBeenCalled();
      expect(chain.getTransaction).not.toHaveBeenCalled();
      expect(chain.getBlock).not.toHaveBeenCalled();
      expect(db.query).not.toHaveBeenCalledWith(
        UPSERT_CHAIN_VOTE_SQL,
        expect.anything(),
      );
    });
  });
}

describe('per-drep residual vote repair', () => {
  it('finishes ingestion but withholds the success marker while a vote stays unplaced', async () => {
    const { db } = await runSync(
      'per-drep',
      [],
      [
        {
          id: '9',
          proposal_id: 'orphan',
          tx_hash: 'tx',
          cert_index: 0,
          voter: 'drep',
          vote: 'yes',
          proposal_tx_hash: null,
          proposal_index: null,
        },
      ],
    );
    expect(db.query).not.toHaveBeenCalledWith(
      expect.stringContaining('drep-votes:last-success'),
      expect.anything(),
    );
  });
  it('records the success marker once no residual remains', async () => {
    const { db } = await runSync('per-drep');
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('drep-votes:last-success'),
      [4],
    );
  });
});

describe('governance ingestion for every voting body', () => {
  it.each(['spo', 'constitutional_committee'] as const)(
    'stores chain time, epoch, anchor and role for %s',
    async (role) => {
      const { db, f, chain } = await runSync('governance', [], [], role);
      expect(db.query).toHaveBeenCalledWith(
        UPSERT_CHAIN_VOTE_SQL,
        expect.arrayContaining([f.voter, role, 4, 'ipfs://rationale']),
      );
      if (role === 'spo')
        expect(chain.getPoolMetadata).toHaveBeenCalledWith(f.voter);
    },
  );
});
