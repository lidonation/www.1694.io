import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { vi } from 'vitest';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { DREP_VOTES_SQL, type DRepVotesQueryResult } from './drep-votes';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('DRep voting record on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const query = (
    vote: string | null = null,
    type: string | null = null,
    status: string | null = null,
    page = 1,
    size = 5,
  ): Promise<DRepVotesQueryResult[]> =>
    runner.query(DREP_VOTES_SQL, [
      ['drep', 'alias'],
      vote,
      type,
      status,
      size,
      (page - 1) * size,
      20,
    ]);
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE TEMP TABLE sync_state (key text, updated_at timestamptz, last_processed_id bigint);
      CREATE TEMP TABLE proposals (id text PRIMARY KEY, tx_hash text, cert_index integer, governance_type text, expiration_epoch integer, ratified_epoch integer, enacted_epoch integer, dropped_epoch integer, expired_epoch integer, block_time timestamptz, governance_description jsonb);
      CREATE TEMP TABLE proposal_metadata (proposal_id text, hash text, json_metadata jsonb);
      CREATE TEMP TABLE proposal_votes (id bigserial, proposal_id text, voter text, voter_role text, vote text, tx_hash text, cert_index integer, block_time timestamptz, vote_epoch integer, block_slot bigint, tx_index integer, anchor_url text, anchor_hash text, voting_power_lovelace bigint);
      CREATE TEMP TABLE drep_timeline_event (id bigserial, drep_id text, event_type text, epoch integer, slot bigint, timestamp timestamptz);
      CREATE TEMP TABLE drep_epoch_stake (drep_id text, amount_lovelace bigint, active boolean, epoch_no integer);
      CREATE TEMP TABLE dreps (drep_id text, voting_power_ada numeric);`);
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await runner.query(`TRUNCATE proposals, proposal_votes, proposal_metadata, drep_timeline_event, dreps;
      INSERT INTO drep_timeline_event (drep_id,event_type,epoch,slot,timestamp) VALUES
      ('drep','registration',10,100,'2026-01-10'),('alias','retirement',14,140,'2026-01-14'),('drep','registration',18,180,'2026-01-18');
      INSERT INTO proposals (id,tx_hash,cert_index,governance_type,expiration_epoch,ratified_epoch,enacted_epoch,dropped_epoch,expired_epoch,block_time) VALUES
      ('a','action-a',0,'info_action',12,NULL,NULL,NULL,12,'2026-01-11'),
      ('b','action-b',1,'parameter_change',13,13,NULL,NULL,NULL,'2026-01-12'),
      ('c','action-c',2,'info_action',19,NULL,NULL,NULL,19,'2026-01-18'),
      ('d','action-d',3,'info_action',21,NULL,NULL,NULL,NULL,'2026-01-19'),
      ('e','action-e',4,NULL,12,NULL,NULL,NULL,12,'2026-01-09'),
      ('gap','action-gap',0,'info_action',16,NULL,NULL,NULL,16,'2026-01-15'),
      ('before','action-before',0,'info_action',8,NULL,NULL,NULL,8,'2026-01-07');
      INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot,tx_index,anchor_url,anchor_hash) VALUES
      ('a','drep','drep','yes','vote-a','2026-01-12',12,120,0,'ipfs://vote','hash'),
      ('b','drep','drep','no','vote-b','2026-01-13',13,130,0,NULL,NULL),
      ('c','drep','drep','abstain','vote-c',NULL,NULL,190,0,NULL,NULL);`);
  });
  it('returns five eligible actions in one order, unknown vote time last, and closed-only totals', async () => {
    const [result] = await query();
    expect(result.total_items).toBe(5);
    expect(result.rows.map((r) => r.id)).toEqual(['d', 'b', 'a', 'e', 'c']);
    expect(result.totals).toEqual({
      yes: 1,
      no: 1,
      abstain: 1,
      didNotVote: 1,
      votes: 3,
      actions: 4,
    });
    expect(result.rows.find((r) => r.id === 'e').vote).toBeNull();
    expect(result.rows.find((r) => r.id === 'a')).toMatchObject({
      vote_tx_hash: 'vote-a',
      anchor_url: 'ipfs://vote',
      anchor_hash: 'hash',
      cert_index: 0,
    });
  });
  it('serves the real repository response with bounded queries and nullable dates/types', async () => {
    const querySpy = vi
      .spyOn(db, 'query')
      .mockImplementation((sql, params) => runner.query(sql, params));
    const chain = { getLatestBlock: vi.fn().mockResolvedValue({ epoch: 20 }) };
    const repo = new DRepRepository(db, chain as unknown as BlockfrostService);
    vi.spyOn(repo, 'getAllDrepIds').mockResolvedValue(['drep', 'alias']);
    const result = await repo.getDRepVotedGovActions('drep');
    expect(result).toMatchObject({
      totalItems: 5,
      totalPages: 1,
      itemsPerPage: 5,
      currentPage: 1,
      epoch: null,
      updatedAt: null,
      chainEpoch: 20,
      totals: { votes: 3, actions: 4 },
    });
    expect(result.data.find((r) => r.proposal_id === 'a')).toMatchObject({
      proposal_tx_hash: 'action-a',
      gov_action_proposal_index: 0,
      rationale: { url: 'ipfs://vote', hash: 'hash' },
    });
    expect(result.data.find((r) => r.proposal_id === 'c')).toMatchObject({
      time_voted: null,
      epoch_no: null,
    });
    expect(result.data.find((r) => r.proposal_id === 'e')).toMatchObject({
      type: null,
      description: { tag: null },
      rationale: null,
    });
    expect(querySpy).toHaveBeenCalledTimes(4);
    querySpy.mockRestore();
  });

  it('combines filters without narrowing the record totals; past-end page is empty', async () => {
    for (const [vote, type, status, ids] of [
      ['did_not_vote', null, null, ['d', 'e']],
      [null, 'parameter_change', null, ['b']],
      [null, null, 'voting_open', ['d']],
      ['no', 'parameter_change', 'ratified', ['b']],
      ['yes', null, 'expired', ['a']],
    ] as const) {
      const [result] = await query(vote, type, status);
      expect(result.rows.map((r) => r.id)).toEqual(ids);
      expect(result.total_items).toBe(ids.length);
      expect(result.totals.actions).toBe(4);
    }
    const [result] = await query(null, null, null, 99);
    expect(result.rows).toEqual([]);
    expect(result.total_items).toBe(5);
  });
  it('deduplicates alias votes using chain position and never counts other voter roles', async () => {
    await runner.query(`INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,tx_hash,block_time,block_slot,tx_index) VALUES
      ('a','alias','drep','no','replacement','2026-01-12',121,0),
      ('a','drep','spo','yes','not-a-drep','2026-02-01',999,0);`);
    const [result] = await query();
    expect(result.rows.filter((r) => r.id === 'a')).toHaveLength(1);
    expect(result.rows.find((r) => r.id === 'a').vote_tx_hash).toBe(
      'replacement',
    );
    expect(result.totals).toMatchObject({
      yes: 0,
      no: 2,
      votes: 3,
      actions: 4,
    });
  });
  it('includes an action open in an earlier registration even if it closes during retirement, but not in totals', async () => {
    await runner.query(
      `INSERT INTO proposals (id,tx_hash,cert_index,governance_type,expiration_epoch,ratified_epoch,enacted_epoch,dropped_epoch,expired_epoch,block_time) VALUES ('overlap','overlap-tx',0,'info_action',16,NULL,NULL,NULL,16,'2026-01-13');`,
    );
    const [result] = await query();
    expect(result.total_items).toBe(6);
    expect(result.rows.map((r) => r.id)).toContain('overlap');
    expect(result.totals.actions).toBe(4);
  });
  it('does not invent missed votes when registration or submission history is unavailable', async () => {
    await runner.query('TRUNCATE drep_timeline_event');
    const [result] = await query();
    expect(result.total_items).toBe(3);
    expect(result.totals).toBeNull();
    await runner.query(`DELETE FROM proposal_votes;`);
    expect((await query())[0]).toMatchObject({ total_items: 0, rows: [] });
  });
  it('has deterministic tie ordering and explicit status precedence, including epoch zero', async () => {
    await runner.query(
      `UPDATE proposals SET enacted_epoch=20 WHERE id='b'; UPDATE proposals SET dropped_epoch=19 WHERE id='c'; UPDATE proposals SET expiration_epoch=NULL WHERE id='d';`,
    );
    expect(
      (await query(null, null, 'enacted'))[0].rows.map((r) => r.id),
    ).toEqual(['b']);
    expect(
      (await query(null, null, 'dropped'))[0].rows.map((r) => r.id),
    ).toEqual(['c']);
    expect(
      (await query(null, null, 'unknown'))[0].rows.map((r) => r.id),
    ).toEqual(['d']);
  });
});
