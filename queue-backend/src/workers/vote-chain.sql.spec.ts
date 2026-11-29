import { repairUnplacedVotes } from './unplaced-vote-repair';
import type { VoteChainReader } from './vote-chain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import {
  UPSERT_CHAIN_VOTE_SQL,
  chainVoteParams,
  persistChainVote,
} from './vote-chain';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('latest vote persistence on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(
      `CREATE TEMP TABLE proposal_votes (id bigserial, proposal_id text, tx_hash text, cert_index integer, voter_role text, voter text, vote text, block_time timestamptz, vote_epoch integer, block_slot bigint, tx_index integer, anchor_url text, anchor_hash text, anchor_fetched boolean, voting_power_lovelace bigint, updated_at timestamptz, UNIQUE (proposal_id,voter));`,
    );
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('resolves a legacy undated current vote before replay so an older transaction cannot replace it', async () => {
    await runner.query(
      "INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,tx_hash,cert_index) VALUES ('legacy','drep','drep','yes','current',0)",
    );
    const identity = {
      txHash: 'old',
      certIndex: 0,
      voter: 'drep',
      proposalTxHash: 'action-tx',
      proposalIndex: 0,
      vote: 'yes' as const,
    };
    const reader = {
      read: (vote: typeof identity) =>
        Promise.resolve({
          blockTime: null,
          voteEpoch: null,
          blockSlot: vote.txHash === 'current' ? '20' : '10',
          txIndex: 0,
          anchorUrl: null,
          anchorHash: null,
          anchorFetched: true,
        }),
    };
    await persistChainVote(runner, reader, 'legacy', identity);
    expect(
      (
        await runner.query(
          "SELECT * FROM proposal_votes WHERE proposal_id='legacy'",
        )
      )[0],
    ).toMatchObject({ tx_hash: 'current', block_slot: '20' });
    await runner.query("DELETE FROM proposal_votes WHERE proposal_id='legacy'");
  });

  it('refreshes only voting power for a stored vote that already has chain provenance', async () => {
    await runner.query(
      "INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,tx_hash,cert_index,block_time,vote_epoch,block_slot,tx_index,anchor_fetched) VALUES ('complete','drep','drep','yes','tx',1,'2026-01-01',3,'30',0,true)",
    );
    const read = vi.fn();
    const wrote = await persistChainVote(
      runner,
      { read },
      'complete',
      {
        txHash: 'tx',
        certIndex: 1,
        voter: 'drep',
        proposalTxHash: 'action-tx',
        proposalIndex: 0,
        vote: 'yes',
      },
      '42',
    );
    expect(wrote).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(
      (
        await runner.query(
          "SELECT voting_power_lovelace FROM proposal_votes WHERE proposal_id='complete'",
        )
      )[0],
    ).toEqual({ voting_power_lovelace: '42' });
    await runner.query(
      "DELETE FROM proposal_votes WHERE proposal_id='complete'",
    );
  });

  it('replaces a vote and clears a removed anchor, but never regresses on replay or same-block transaction order', async () => {
    const base = {
      voter: 'drep',
      proposalTxHash: 'action',
      proposalIndex: 0,
      certIndex: 2,
      vote: 'yes' as const,
    };
    const write = (
      txHash: string,
      slot: string,
      index: number,
      anchor: string | null,
    ) =>
      runner.query(
        UPSERT_CHAIN_VOTE_SQL,
        chainVoteParams(
          'action',
          { ...base, txHash },
          {
            blockTime: new Date('2026-01-01'),
            voteEpoch: 2,
            blockSlot: slot,
            txIndex: index,
            anchorFetched: true,
            anchorUrl: anchor,
            anchorHash: anchor,
          },
        ),
      );
    await write('first', '10', 1, null);
    await write('rationale', '10', 2, 'ipfs://anchor');
    await write('first', '10', 1, null);
    expect(
      (await runner.query('SELECT * FROM proposal_votes'))[0],
    ).toMatchObject({
      tx_hash: 'rationale',
      anchor_url: 'ipfs://anchor',
      cert_index: 2,
    });
    await write('clear', '11', 0, null);
    expect(
      (await runner.query('SELECT * FROM proposal_votes'))[0],
    ).toMatchObject({ tx_hash: 'clear', anchor_url: null, anchor_hash: null });
    expect(
      await runner.query(
        'SELECT count(*)::integer AS count FROM proposal_votes',
      ),
    ).toEqual([{ count: 1 }]);
  });
  it('keeps residual dates null while unresolved, then repairs the same row without duplicates', async () => {
    await runner.query(`CREATE TEMP TABLE proposals(id text,tx_hash text,cert_index int);
      INSERT INTO proposals VALUES('residual','proposal-tx',0);
      INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,cert_index) VALUES('residual','drep','drep','yes','vote-tx',0)`);
    const fields = {
      blockTime: null as Date | null,
      voteEpoch: null as number | null,
      blockSlot: '50',
      txIndex: 0,
      anchorUrl: null,
      anchorHash: null,
      anchorFetched: true,
    };
    const reader = {
      read: vi.fn().mockImplementation(() => Promise.resolve({ ...fields })),
    };
    await expect(
      repairUnplacedVotes(
        runner as unknown as DataSource,
        reader as unknown as VoteChainReader,
      ),
    ).resolves.toBe(1);
    expect(
      await runner.query(
        "SELECT block_time,vote_epoch FROM proposal_votes WHERE proposal_id='residual'",
      ),
    ).toEqual([{ block_time: null, vote_epoch: null }]);
    fields.blockTime = new Date('2026-01-01');
    fields.voteEpoch = 600;
    await expect(
      repairUnplacedVotes(
        runner as unknown as DataSource,
        reader as unknown as VoteChainReader,
      ),
    ).resolves.toBe(0);
    expect(
      await runner.query(
        "SELECT block_time,vote_epoch FROM proposal_votes WHERE proposal_id='residual'",
      ),
    ).toEqual([{ block_time: fields.blockTime, vote_epoch: 600 }]);
  });
});
