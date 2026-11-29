import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { CommitteeEpochState1795975800000 } from '../migrations/1795975800000-CommitteeEpochState';
import { loadGovernanceTallies } from './governance-tally-source';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('committee epochs on disposable PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const schema = `committee_reader440_${process.pid}`;
  const migration = new CommitteeEpochState1795975800000();
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
    await migration.up(runner);
    await runner.query(`CREATE TABLE proposals(id text,governance_type text,governance_description jsonb,ratified_epoch integer,enacted_epoch integer,dropped_epoch integer,expired_epoch integer,expiration_epoch integer);
      CREATE TABLE proposal_votes(id bigserial,proposal_id text,voter text,voter_role text,vote text,voting_power_lovelace bigint,vote_epoch integer,block_slot bigint,tx_index integer,block_time timestamptz);
      CREATE TABLE drep_epoch_stake(drep_id text,epoch_no integer,amount_lovelace bigint);`);
  });
  beforeEach(async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    await runner.query('BEGIN');
    await runner.query(`INSERT INTO proposals SELECT 'a'||n,'hard_fork_initiation',null,12,null,null,null,40 FROM generate_series(1,30) n;
      INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,vote_epoch,block_slot) VALUES
      ('a1','old','constitutional_committee','yes',10,10),('a1','new','constitutional_committee','no',11,20),
      ('a2','old','constitutional_committee','yes',10,10);
      INSERT INTO committee_epoch_states(network,epoch_no,source,complete,expected_member_count,confidence,threshold_numerator,threshold_denominator)
      VALUES ('preview',12,'fixture',true,2,'normal',2,3),('mainnet',12,'other-network',true,0,'no_confidence',null,null),('preview',13,'fixture',true,1,'normal',1,2);
      UPDATE proposals SET ratified_epoch=13 WHERE id='a30';
      INSERT INTO committee_epoch_members VALUES ('preview',12,'cold-a','new',ARRAY['old','new'],12,false),('preview',12,'cold-b','other',ARRAY['other'],20,false),('preview',13,'cold-z','z',ARRAY['z'],20,false);`);
  });
  afterEach(async () => {
    await runner.query('ROLLBACK');
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await runner?.query(`DROP SCHEMA ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  async function load() {
    const query = vi.fn((sql: string, args: unknown[]) =>
      runner.query(sql, args),
    );
    const chain = {
      getEpochParameters: (epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: 10,
          dvt_hard_fork_initiation: 0.6,
          pvt_hard_fork_initiation: 0.51,
        }),
    } as unknown as BlockfrostService;
    const result = await loadGovernanceTallies(
      { query } as unknown as DataSource,
      chain,
      Array.from({ length: 30 }, (_, i) => `a${i + 1}`),
    );
    return { result, query };
  }
  it('reads a page in two queries, resolves old hot keys and keeps latest chain order', async () => {
    const { result, query } = await load();
    expect(query).toHaveBeenCalledTimes(2);
    expect(
      result.get('a1')?.tallies.find((t) => t.body === 'committee'),
    ).toMatchObject({
      yes: 1,
      no: 1,
      membersSeated: 2,
      seatedYes: 0,
      seatedNo: 2,
      seatedAbstain: 0,
      yesPercentage: 0,
      noPercentage: 100,
    });
    expect(
      result.get('a2')?.tallies.find((t) => t.body === 'committee'),
    ).toMatchObject({ membersSeated: 2, yesPercentage: 50, noPercentage: 50 });
    expect(
      result.get('a30')?.tallies.find((t) => t.body === 'committee'),
    ).toMatchObject({ membersSeated: 1, yesPercentage: 0, noPercentage: 100 });
  });
  it('rejects short or incomplete sets and never substitutes another epoch/network', async () => {
    await runner.query(
      "UPDATE committee_epoch_states SET expected_member_count=3 WHERE network='preview'",
    );
    expect(
      (await load()).result
        .get('a1')
        ?.tallies.find((t) => t.body === 'committee')?.membersSeated,
    ).toBeNull();
    await runner.query(
      "UPDATE committee_epoch_states SET expected_member_count=2,complete=false WHERE network='preview'",
    );
    expect(
      (await load()).result
        .get('a1')
        ?.tallies.find((t) => t.body === 'committee')?.threshold,
    ).toBeNull();
    await runner.query(
      "DELETE FROM committee_epoch_states WHERE network='preview'",
    );
    expect(
      (await load()).result
        .get('a1')
        ?.tallies.find((t) => t.body === 'committee')?.membersSeated,
    ).toBeNull();
  });
  it('migration down and up remove/recreate only committee tables', async () => {
    await migration.down(runner);
    expect(
      await runner.query("SELECT to_regclass('committee_epoch_states') AS t"),
    ).toEqual([{ t: null }]);
    await migration.up(runner);
    expect(
      await runner.query(
        'SELECT count(*)::int AS n FROM committee_epoch_members',
      ),
    ).toEqual([{ n: 0 }]);
    expect(
      await runner.query('SELECT count(*)::int AS n FROM proposals'),
    ).toEqual([{ n: 30 }]);
  });
});
