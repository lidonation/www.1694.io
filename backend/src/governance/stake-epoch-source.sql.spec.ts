import { AddDRepEpochProvenance1795986000000 } from '../migrations/1795986000000-AddDRepEpochProvenance';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AddGovernanceStakeEpochs1795979000000 } from '../migrations/1795979000000-AddGovernanceStakeEpochs';
import { loadStakeEpochs } from './stake-epoch-source';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'stake epoch migration and completeness on PostgreSQL',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    const schema = `stake_${randomUUID().replaceAll('-', '')}`;
    const migration = new AddGovernanceStakeEpochs1795979000000();
    const load = () =>
      loadStakeEpochs(
        {
          query: (sql: string, args: unknown[]) => runner.query(sql, args),
        } as unknown as DataSource,
        [12, 13],
      );
    beforeAll(async () => {
      vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
      db = await new DataSource({ type: 'postgres', url }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await runner.query(
        `CREATE SCHEMA ${schema}; SET search_path TO ${schema}`,
      );
      await migration.up(runner);
      await new AddDRepEpochProvenance1795986000000().up(runner);
    });
    beforeEach(async () => {
      await runner.query('TRUNCATE governance_stake_epochs CASCADE');
    });
    afterAll(async () => {
      vi.unstubAllEnvs();
      await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
    });
    it('never returns partial/default-unknown epochs; complete empty distributions remain distinct from missing', async () => {
      await runner.query(
        `INSERT INTO governance_stake_epochs(body,epoch_no,expected_members,complete,source) VALUES ('spo',12,1,false,'fixture'),('drep',13,0,true,'fixture')`,
      );
      expect((await load()).get(12)?.poolDistribution).toBeNull();
      expect((await load()).get(13)?.drepDistribution).toBeNull();
      await runner.query(
        `INSERT INTO governance_stake_epoch_members VALUES ('spo',12,repeat('ab',28),12345678901234567,true,NULL)`,
      );
      await runner.query(
        `UPDATE governance_stake_epochs SET complete=true WHERE body='spo'`,
      );
      expect((await load()).get(12)?.poolDistribution).toBeNull();
      await runner.query(
        `UPDATE governance_stake_epoch_members SET default_vote='none'`,
      );
      const result = (await load()).get(12)?.poolDistribution;
      expect(result?.[0].stakeLovelace).toBe('12345678901234567');
      await runner.query(
        `UPDATE governance_stake_epochs SET expected_members=2 WHERE body='spo'`,
      );
      expect((await load()).get(12)?.poolDistribution).toBeNull();
    });
    it('enforces identities, amounts, defaults and referential integrity in the database', async () => {
      await runner.query(`INSERT INTO governance_stake_epochs(body,epoch_no,expected_members,complete,source) VALUES ('spo',12,1,false,'fixture');
        INSERT INTO governance_stake_epoch_members VALUES ('spo',12,repeat('ab',28),1,true,'none')`);
      for (const sql of [
        `INSERT INTO governance_stake_epoch_members VALUES ('spo',12,repeat('ab',28),1,true,'none')`,
        `INSERT INTO governance_stake_epoch_members VALUES ('spo',12,'other',-1,true,'none')`,
        `INSERT INTO governance_stake_epoch_members VALUES ('spo',12,'other',1,true,'yes')`,
        `INSERT INTO governance_stake_epoch_members VALUES ('spo',99,'other',1,true,'none')`,
      ])
        await expect(runner.query(sql)).rejects.toThrow();
    });
    it('reverts cleanly and can recreate the schema', async () => {
      await new AddDRepEpochProvenance1795986000000().down(runner);
      await migration.down(runner);
      await migration.up(runner);
      await new AddDRepEpochProvenance1795986000000().up(runner);
      expect((await load()).get(12)?.poolDistribution).toBeNull();
    });
  },
);
