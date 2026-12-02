import { ProposalVotesService } from './proposal-votes.service';
import { proposalVotesQuerySchema } from './proposal-votes.schemas';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { bech32 } from 'bech32';
import { vi } from 'vitest';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { proposalVotesSql } from './proposal-votes.sql';
import { ActionVoteRows1796175000000 } from '../migrations/1796175000000-ActionVoteRows';
import { ActionVotePowerIndex1796175000001 } from '../migrations/1796175000001-ActionVotePowerIndex';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('governance action vote pages on PostgreSQL', () => {
  let db: DataSource;
  let q: QueryRunner;
  const id = 'aa'.repeat(32) + '#0';
  const members = [
    { voter: 'cold1', aliases: ['hot1', 'earlier-hot1'] },
    { voter: 'cold2', aliases: ['hot2'] },
  ];
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    await q.query(`CREATE TEMP TABLE proposal_votes(id bigserial,proposal_id text,tx_hash text,cert_index integer,voter_role text,voter text,vote text,block_time timestamptz,vote_epoch integer,block_slot bigint,tx_index integer,anchor_url text,anchor_hash text,voting_power_lovelace bigint);
   CREATE TEMP TABLE dreps(drep_id text,metadata jsonb,has_script boolean);`);
    await q.startTransaction();
    await new ActionVoteRows1796175000000().up(q);
    await q.query(
      `INSERT INTO proposal_votes(proposal_id,tx_hash,cert_index,voter_role,voter,vote,block_time,vote_epoch,block_slot,tx_index,voting_power_lovelace)
   SELECT $1,'tx'||i,0,'drep','drep'||lpad(i::text,2,'0'),CASE WHEN i%2=0 THEN 'yes' ELSE 'no' END,
     to_timestamp(1000+i),5,100+i,0,i::bigint*1000000000000 FROM generate_series(1,12) i;
   `,
      [id],
    );
    await q.query(
      `INSERT INTO dreps VALUES('drep01','{"json_metadata":{"body":{"givenName":"Lovelace"}}}',true)`,
    );
    await q.query(
      `INSERT INTO proposal_votes(proposal_id,tx_hash,cert_index,voter_role,voter,vote,block_time,vote_epoch,block_slot,tx_index,voting_power_lovelace,anchor_url,anchor_hash)
    VALUES($1,'pooltx',0,'spo','pool1','abstain',to_timestamp(1020),5,120,0,20,'ipfs://pool','hash'),
    ($1,'cctx',0,'constitutional_committee','hot1','yes',to_timestamp(1030),5,130,0,999,'ipfs://cc','hash');`,
      [id],
    );
    await q.query(
      `INSERT INTO proposal_vote_history VALUES($1,'drep12','drep','oldtx',0,'no',4,90,0)`,
      [id],
    );
    await q.query(
      `INSERT INTO committee_member_names VALUES('preview','cold1',1,5,'Member One','curated source')`,
    );
  });
  afterAll(async () => {
    await q?.rollbackTransaction();
    await q?.release();
    if (db?.isInitialized) await db.destroy();
  });
  async function list(
    body = 'dreps',
    vote: string | null = null,
    search = '',
    sort: 'power' | 'newest' | 'oldest' = 'power',
    limit = 10,
    offset = 0,
    action = id,
  ) {
    const [result] = await q.query(proposalVotesSql(sort), [
      action,
      JSON.stringify(members),
      'preview',
      5,
      body,
      vote,
      search,
      limit,
      offset,
    ]);
    return result;
  }
  it('defaults ten rows, exact bigint order, second page and replaced epoch', async () => {
    const r = await list();
    expect(r.total).toBe(12);
    expect(r.items).toHaveLength(10);
    expect(r.items[0]).toMatchObject({
      voterId: 'drep12',
      votingPowerLovelace: '12000000000000',
      replacedVote: { vote: 'no', epoch: 4 },
    });
    expect((await list('dreps', null, '', 'power', 10, 10)).items).toHaveLength(
      2,
    );
    expect((await list('dreps', null, '', 'power', 10, 100)).items).toEqual([]);
  });
  it('filters without changing body counts, and supports five-row cards', async () => {
    const r = await list('dreps', 'no');
    expect(r.total).toBe(6);
    expect(r.counts.dreps).toMatchObject({ yes: 6, no: 6, abstain: 0 });
    expect(r.counts.pools.abstain).toBe(1);
    expect((await list('dreps', null, '', 'power', 5)).items).toHaveLength(5);
  });
  it('searches names and raw IDs literally and sorts by actual time', async () => {
    expect((await list('dreps', null, 'lovelace')).items[0]).toMatchObject({
      voterId: 'drep01',
      name: 'Lovelace',
      isScript: true,
    });
    expect((await list('pools', null, 'pool1')).items[0]).toMatchObject({
      name: null,
    });
    expect((await list('dreps', null, '%', 'power')).total).toBe(0);
    expect((await list('dreps', null, '', 'oldest')).items[0].voterId).toBe(
      'drep01',
    );
    expect((await list('dreps', null, '', 'newest')).items[0].voterId).toBe(
      'drep12',
    );
  });
  it('lists every committee member, null power, no-vote row, term name and anchors', async () => {
    const r = await list('committee');
    expect(r.total).toBe(2);
    expect(r.counts.committee).toMatchObject({ yes: 1, didNotVote: 1 });
    expect(r.items[0]).toMatchObject({
      voterId: 'cold1',
      name: 'Member One',
      vote: 'yes',
      votingPowerLovelace: null,
      rationale: { url: 'ipfs://cc', hash: 'hash' },
    });
    expect(r.items[1]).toMatchObject({
      voterId: 'cold2',
      vote: null,
      epoch: null,
      votingPowerLovelace: null,
    });
    expect((await list('committee', 'yes')).total).toBe(1);
  });
  it('finds the replaced committee vote across a hot-key rotation', async () => {
    await q.query(
      `INSERT INTO proposal_vote_history VALUES($1,'earlier-hot1','constitutional_committee','earlier-tx',0,'no',4,90,0)`,
      [id],
    );
    const r = await list('committee');
    expect(r.items[0].replacedVote).toEqual({ vote: 'no', epoch: 4 });
  });

  it('returns an empty voted-body page with zero raw counts for an empty action', async () => {
    const r = await list('dreps', null, '', 'power', 10, 0, 'empty');
    expect(r.items).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.counts.dreps).toBeUndefined();
  });
  it('resolves a hash/index request to the provider-stored CIP-129 primary key', async () => {
    const hash = 'bb'.repeat(32);
    const stored = bech32.encode(
      'gov_action',
      bech32.toWords(
        Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([2])]),
      ),
      128,
    );
    await q.query(
      `CREATE TEMP TABLE proposals(id text,tx_hash text,cert_index integer,ratified_epoch integer,dropped_epoch integer,expired_epoch integer,enacted_epoch integer)`,
    );
    await q.query(`INSERT INTO proposals VALUES($1,$2,2,5,NULL,NULL,NULL)`, [
      stored,
      hash,
    ]);
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    try {
      const service = new ProposalVotesService(
        { query: q.query.bind(q) } as unknown as DataSource,
        {} as BlockfrostService,
      );
      const result = await service.list(
        hash + '#2',
        proposalVotesQuerySchema.parse({}),
      );
      expect(result.id).toBe(stored);
      expect(result.canonicalId).toBe(stored);
      expect(result.items).toEqual([]);
      expect(
        (await service.list(stored, proposalVotesQuerySchema.parse({})))
          .canonicalId,
      ).toBe(stored);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('reverts the migration without touching current votes', async () => {
    await q.query('SAVEPOINT revert');
    await new ActionVoteRows1796175000000().down(q);
    expect(
      (await q.query('SELECT count(*)::int AS n FROM proposal_votes'))[0].n,
    ).toBe(14);
    await q.query('ROLLBACK TO SAVEPOINT revert');
  });
});

describe.skipIf(!url)('vote power index without table-wide write lock', () => {
  it('creates and drops concurrently outside a transaction', async () => {
    const db = await new DataSource({ type: 'postgres', url }).initialize();
    const q = db.createQueryRunner();
    await q.connect();
    try {
      await q.query(
        'CREATE TEMP TABLE proposal_votes(proposal_id text,voter_role text,voting_power_lovelace bigint,voter text)',
      );
      const migration = new ActionVotePowerIndex1796175000001();
      expect(migration.transaction).toBe(false);
      await migration.up(q);
      expect(
        await q.query(
          "SELECT indexname FROM pg_indexes WHERE indexname='idx_vote_body_power'",
        ),
      ).toHaveLength(1);
      await migration.down(q);
    } finally {
      await q.release();
      await db.destroy();
    }
  });
});
