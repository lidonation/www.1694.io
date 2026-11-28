import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { PROFILE_PARTICIPATION_SQL } from './profile-participation';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('profile participation SQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const read = async (ids: string[][]) =>
    (await runner.query(PROFILE_PARTICIPATION_SQL, ids)) as Array<{
      registration_epoch: number | null;
      total_actions: string;
      participation: string;
    }>;

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.query(`CREATE TEMP TABLE drep_timeline_event (
      id bigserial, drep_id text, event_type text, epoch integer, slot bigint);
      CREATE TEMP TABLE proposals (id text PRIMARY KEY, ratified_epoch integer, dropped_epoch integer, expired_epoch integer);
      CREATE TEMP TABLE proposal_votes (proposal_id text, voter text, voter_role text, vote text);`);
  });
  beforeEach(async () => {
    await runner.query(`TRUNCATE drep_timeline_event, proposals, proposal_votes;
      INSERT INTO drep_timeline_event (drep_id,event_type,epoch,slot) VALUES ('drep','registration',10,100);
      INSERT INTO proposals VALUES ('before',9,NULL,NULL),('boundary',10,NULL,NULL),
      ('ratified',11,12,NULL),('dropped',NULL,12,NULL),('expired',NULL,NULL,13),('open',NULL,NULL,NULL);
      INSERT INTO proposal_votes VALUES ('before','drep','drep','yes'),('boundary','alias','drep','Abstain'),
      ('ratified','drep','drep','yes'),('ratified','alias','drep','no'),('open','drep','drep','yes'),
      ('dropped','drep','spo','yes'),('expired','other','drep','no');`);
  });
  afterAll(async () => {
    await runner?.release();
    await db?.destroy();
  });
  it('counts closed eligible actions once, only DRep Yes/No/Abstain votes, across aliases', async () => {
    expect(await read([['drep', 'alias']])).toEqual([
      { registration_epoch: 10, total_actions: '4', participation: '2' },
    ]);
  });
  it('excludes retirement gaps but retains the full re-registration record', async () => {
    await runner.query(`INSERT INTO drep_timeline_event (drep_id,event_type,epoch,slot) VALUES
      ('alias','retirement',12,120), ('drep','registration',13,130);`);
    expect(await read([['drep', 'alias']])).toEqual([
      { registration_epoch: 10, total_actions: '3', participation: '2' },
    ]);
  });
  it('distinguishes an empty window from unavailable registration', async () => {
    await runner.query('TRUNCATE proposals');
    expect((await read([['drep']]))[0]).toEqual({
      registration_epoch: 10,
      total_actions: '0',
      participation: '0',
    });
    expect((await read([['missing']]))[0].registration_epoch).toBeNull();
  });
});
