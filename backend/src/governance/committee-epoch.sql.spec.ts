import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { CommitteeEpochState1795975800000 } from '../migrations/1795975800000-CommitteeEpochState';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'committee epoch migration on disposable PostgreSQL',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    const schema = `committee_reader440_${process.pid}`;
    const migration = new CommitteeEpochState1795975800000();
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await runner.query(
        `CREATE SCHEMA ${schema}; SET search_path TO ${schema}`,
      );
      await migration.up(runner);
      await runner.query('CREATE TABLE proposals(id text)');
    });
    beforeEach(async () => {
      await runner.query('BEGIN');
      await runner.query(
        `INSERT INTO proposals SELECT 'a'||n FROM generate_series(1,30) n;
      INSERT INTO committee_epoch_states(network,epoch_no,source,complete,expected_member_count,confidence,threshold_numerator,threshold_denominator)
      VALUES ('preview',12,'fixture',true,1,'normal',2,3);
      INSERT INTO committee_epoch_members VALUES ('preview',12,'cold-a','new',ARRAY['old','new'],12,false);`,
      );
    });
    afterEach(async () => {
      await runner.query('ROLLBACK');
    });
    afterAll(async () => {
      await runner?.query(`DROP SCHEMA ${schema} CASCADE`);
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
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
  },
);
