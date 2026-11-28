import {
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  describe,
  it,
  expect,
} from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { bech32 } from 'bech32';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { loadGovernanceTallies } from './governance-tally-source';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('historical tally facts on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const chain = {
    getEpochParameters: (epoch: number) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 10,
        dvt_hard_fork_initiation: 0.6,
        pvt_hard_fork_initiation: 0.51,
      }),
  } as unknown as BlockfrostService;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE TEMP TABLE proposals(id text,governance_type text,governance_description jsonb,ratified_epoch integer,enacted_epoch integer,dropped_epoch integer,expired_epoch integer, expiration_epoch integer);
   CREATE TEMP TABLE proposal_votes(id bigserial,proposal_id text,voter text,voter_role text,vote text,voting_power_lovelace bigint,vote_epoch integer,block_slot bigint,tx_index integer,block_time timestamptz);
   CREATE TEMP TABLE drep_epoch_stake(drep_id text,epoch_no integer,amount_lovelace bigint);
   CREATE TEMP TABLE dreps(drep_id text,voting_power_ada numeric);
   INSERT INTO proposals VALUES ('a','hard_fork_initiation',null,12,null,null,null,40);
   INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,voting_power_lovelace,vote_epoch,block_slot) VALUES
   ('a','d','drep','yes',1000000,10,1),('a','fallback','drep','no',null,10,2),
   ('a','missing','drep','no',null,9,3),('a','p','spo','yes',3000000,10,4),
   ('a','c','constitutional_committee','yes',null,10,5);
   INSERT INTO drep_epoch_stake VALUES ('fallback',10,2000000),('missing',10,999999999);
   INSERT INTO dreps VALUES ('d',999999999),('fallback',88888888);`);
  });
  beforeEach(async () => {
    await runner.query('BEGIN');
  });
  afterEach(async () => {
    await runner.query('ROLLBACK');
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  const load = () =>
    loadGovernanceTallies(
      {
        query: (sql: string, args: unknown[]) => runner.query(sql, args),
      } as unknown as DataSource,
      chain,
      ['a'],
    );
  it('does not move when current delegation changes; retains pool and committee facts without inventing their denominator', async () => {
    const before = (await load()).get('a');
    expect(before).toMatchObject({
      cc_yes_count: 1,
      spo_yes_count: 1,
      drep_yes_stake: 1,
      drep_no_stake: null,
    });
    expect(before?.tallies.find((t) => t.body === 'spo')).toMatchObject({
      yesStakeLovelace: '3000000',
      yesPercentage: null,
      threshold: 51,
    });
    await runner.query('UPDATE dreps SET voting_power_ada=1');
    expect((await load()).get('a')).toEqual(before);
  });
  it('uses exact vote-epoch fallback but never a later/nearest epoch for missing power', async () => {
    await runner.query("DELETE FROM proposal_votes WHERE voter='missing'");
    expect((await load()).get('a')?.drep_no_stake).toBe(2);
  });
  it('latest vote wins across DRep identifier aliases and roles stay distinct', async () => {
    const credential = Buffer.from('a'.repeat(56), 'hex');
    const legacy = bech32.encode('drep', bech32.toWords(credential));
    const modern = bech32.encode(
      'drep',
      bech32.toWords(Buffer.concat([Buffer.from([0x22]), credential])),
    );
    await runner.query(
      `INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,voting_power_lovelace,vote_epoch,block_slot) VALUES
    ('a',$1,'drep','yes',10,10,10),('a',$2,'drep','no',20,10,11),('a',$1,'spo','yes',30,10,12)`,
      [legacy, modern],
    );
    const result = (await load()).get('a');
    expect(result?.drep_yes_count).toBe(1);
    expect(result?.drep_no_count).toBe(3);
    expect(result?.spo_yes_count).toBe(2);
  });
});
