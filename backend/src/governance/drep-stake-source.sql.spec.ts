import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { bech32 } from 'bech32';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { AddGovernanceStakeEpochs1795979000000 } from '../migrations/1795979000000-AddGovernanceStakeEpochs';
import { AddDRepEpochProvenance1795986000000 } from '../migrations/1795986000000-AddDRepEpochProvenance';
import { loadGovernanceTallies } from './governance-tally-source';
import { loadStakeEpochs } from './stake-epoch-source';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('DRep exact-epoch tally reads on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const schema = `drep441_reader_${process.pid}`;
  const voter = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));
  const baseMigration = new AddGovernanceStakeEpochs1795979000000();
  const migration = new AddDRepEpochProvenance1795986000000();
  beforeAll(async () => {
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'preview');
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
    await baseMigration.up(runner);
    await migration.up(runner);
    await runner.query(
      `CREATE TABLE proposals(id text,governance_type text,governance_description jsonb,ratified_epoch integer,enacted_epoch integer,dropped_epoch integer,expired_epoch integer,expiration_epoch integer);
      CREATE TABLE proposal_votes(id bigserial,proposal_id text,voter text,voter_role text,vote text,voting_power_lovelace bigint,vote_epoch integer,block_slot bigint,tx_index integer,block_time timestamptz);
      CREATE TABLE drep_epoch_stake(drep_id text,epoch_no integer,amount_lovelace bigint);
      INSERT INTO proposals SELECT n::text,'new_constitution',NULL,CASE WHEN n<10 THEN 12 ELSE 13 END,NULL,NULL,NULL,40 FROM generate_series(0,19) n`,
    );
    await runner.query(
      `INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,voting_power_lovelace,vote_epoch,block_slot) SELECT id,$1,'drep','yes',NULL,10,1 FROM proposals`,
      [voter],
    );
    for (const epoch of [12, 13]) {
      await runner.query(
        "INSERT INTO governance_stake_epochs VALUES ('drep',$1,3,true,'fixture',now())",
        [epoch],
      );
      await runner.query(
        "INSERT INTO drep_stake_epoch_provenance VALUES ('drep',$1,'preview',100)",
        [epoch],
      );
      await runner.query(
        `INSERT INTO governance_stake_epoch_members VALUES
        ('drep',$1,$2,60,true,'none'),('drep',$1,'drep_always_abstain',20,true,'none'),('drep',$1,'drep_always_no_confidence',20,true,'none')`,
        [epoch, voter],
      );
    }
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('loads a twenty-action multi-epoch page in three queries and never drifts to a later distribution', async () => {
    const query = vi.fn((sql: string, args: unknown[]) =>
      runner.query(sql, args),
    );
    const source = { query } as unknown as DataSource;
    const chain = {
      getEpochParameters: (epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: 10,
          dvt_update_to_constitution: 0.75,
        }),
    } as unknown as BlockfrostService;
    const ids = Array.from({ length: 20 }, (_, i) => String(i));
    const result = await loadGovernanceTallies(source, chain, ids);
    expect(query).toHaveBeenCalledTimes(3);
    for (const value of result.values())
      expect(value.tallies.find((t) => t.body === 'drep')).toMatchObject({
        yesPercentage: 75,
        noPercentage: 25,
      });
    await runner.query(
      "INSERT INTO governance_stake_epochs VALUES ('drep',14,2,true,'later',now()); INSERT INTO drep_stake_epoch_provenance VALUES ('drep',14,'preview',2); INSERT INTO governance_stake_epoch_members VALUES ('drep',14,'drep_always_abstain',1,true,'none'),('drep',14,'drep_always_no_confidence',1,true,'none')",
    );
    // A fresh DataSource facade avoids relying on the cache to prove historical stability.
    expect(
      await loadGovernanceTallies(
        {
          query: (s: string, a: unknown[]) => runner.query(s, a),
        } as unknown as DataSource,
        chain,
        ids,
      ),
    ).toEqual(result);
    await loadGovernanceTallies(source, chain, ids);
    expect(query).toHaveBeenCalledTimes(5);
  });
  it('refuses missing options, mismatched totals and incomplete markers on actual rows', async () => {
    const load = () =>
      loadStakeEpochs(
        {
          query: (s: string, a: unknown[]) => runner.query(s, a),
        } as unknown as DataSource,
        [12],
      );
    await runner.startTransaction();
    try {
      await runner.query(
        "UPDATE governance_stake_epochs SET complete=false WHERE body='drep' AND epoch_no=12",
      );
      expect((await load()).get(12)?.drepDistribution).toBeNull();
      await runner.query(
        "UPDATE governance_stake_epochs SET complete=true WHERE body='drep' AND epoch_no=12; UPDATE drep_stake_epoch_provenance SET expected_total_lovelace=99 WHERE epoch_no=12",
      );
      expect((await load()).get(12)?.drepDistribution).toBeNull();
      await runner.query(
        "UPDATE drep_stake_epoch_provenance SET expected_total_lovelace=80 WHERE epoch_no=12; UPDATE governance_stake_epochs SET expected_members=2 WHERE body='drep' AND epoch_no=12; DELETE FROM governance_stake_epoch_members WHERE epoch_no=12 AND voter='drep_always_abstain'",
      );
      expect((await load()).get(12)?.drepDistribution).toBeNull();
    } finally {
      await runner.rollbackTransaction();
    }
  });
  it('enforces provenance network, total and foreign key constraints; migration reverses and reapplies', async () => {
    for (const sql of [
      "UPDATE drep_stake_epoch_provenance SET network='preprod'",
      'UPDATE drep_stake_epoch_provenance SET expected_total_lovelace=-1',
      "INSERT INTO drep_stake_epoch_provenance VALUES ('drep',999,'preview',0)",
    ])
      await expect(runner.query(sql)).rejects.toThrow();
    await migration.down(runner);
    await migration.up(runner);
    expect(
      (
        await loadStakeEpochs(
          {
            query: (s: string, a: unknown[]) => runner.query(s, a),
          } as unknown as DataSource,
          [12],
        )
      ).get(12)?.drepDistribution,
    ).toBeNull();
  });
});
