import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { AddTimelineRepairState1795990000000 } from '../migrations/1795990000000-AddTimelineRepairState';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('timeline repair migration on PostgreSQL', () => {
  let db: DataSource, runner: QueryRunner;
  const migration = new AddTimelineRepairState1795990000000();
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query(
      'CREATE SCHEMA timeline_repair_test; SET LOCAL search_path TO timeline_repair_test',
    );
    await runner.query(`CREATE TABLE drep_timeline_event(id bigserial PRIMARY KEY,drep_id text,stake_address text,timestamp timestamptz,tx_hash text,metadata jsonb,event_type text DEFAULT 'undelegation',slot bigint,block_hash text,tx_index int);
   INSERT INTO drep_timeline_event(drep_id,stake_address,timestamp,tx_hash,metadata) VALUES('drep','stake','2026-01-01','synthetic-undelegation-drep-stake','{"target_drep":null}'),('drep','stake','2026-01-02','ledger-tx','{}')`);
    await migration.up(runner);
  });
  afterAll(async () => {
    await runner?.rollbackTransaction();
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('preserves legacy observations verbatim without fabricating ledger history', async () => {
    expect(
      await runner.query('SELECT * FROM timeline_snapshot_observation'),
    ).toEqual([]);
    expect(
      await runner.query(
        'SELECT count(*)::int AS count FROM drep_timeline_event',
      ),
    ).toEqual([{ count: 2 }]);
  });
  it('keeps repeated observations distinct but identical retries idempotent', async () => {
    const sql = `INSERT INTO timeline_snapshot_observation(drep_id,stake_address,observed_at,source,payload) VALUES('drep','stake',$1,'delegator_snapshot','{}') ON CONFLICT DO NOTHING`;
    await runner.query(sql, ['2026-01-03']);
    await runner.query(sql, ['2026-01-03']);
    await runner.query(sql, ['2026-01-04']);
    expect(
      await runner.query(
        "SELECT count(*)::int AS count FROM timeline_snapshot_observation WHERE source='delegator_snapshot'",
      ),
    ).toEqual([{ count: 2 }]);
    await expect(migration.down(runner)).rejects.toThrow(
      'Export snapshot observations',
    );
  });
  it('source rollback removes the invalidated processing gap', async () => {
    await runner.query(
      "INSERT INTO timeline_event_gap(event_id,reason) VALUES(2,'processing')",
    );
    await runner.query('DELETE FROM drep_timeline_event WHERE id=2');
    expect(await runner.query('SELECT * FROM timeline_event_gap')).toEqual([]);
  });
  it('exports unverified source diagnostics without claiming canonical completeness', async () => {
    await runner.query(`CREATE TABLE proposal_votes(voter text,voter_role text,block_time timestamptz,vote_epoch int,block_slot bigint);
      INSERT INTO proposal_votes VALUES('drep','drep',NULL,NULL,NULL);
      CREATE TABLE sync_state(key text,last_processed_id bigint,updated_at timestamptz);
      INSERT INTO sync_state VALUES('timeline_watcher_last_id',1,now())`);
    const sql = readFileSync(
      resolve(
        __dirname,
        '../../../queue-backend/scripts/timeline-chain-audit.sql',
      ),
      'utf8',
    )
      .replace(/^\\set.*$/gm, '')
      .replace(
        'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;',
        '',
      )
      .replace('COMMIT;', '')
      .replaceAll(":'network'", "'mainnet'")
      .replaceAll(":'source_revision'", "'test-revision'")
      .replaceAll(":'aliases'", `'["drep"]'`);
    const [result] = await runner.query(sql);
    const receipt = Object.values(result)[0];
    expect(receipt).toMatchObject({
      network: 'mainnet',
      coverage: 'unverified',
      votes: { stored: 1, unplaced: 1 },
      consumerCheckpoint: { last_processed_id: 1 },
    });
  });
  it('reverts cleanly after new observations and pending gaps are exported', async () => {
    await runner.query(
      "DELETE FROM timeline_snapshot_observation WHERE source='delegator_snapshot'",
    );
    await runner.query(
      "INSERT INTO timeline_event_gap(event_id,reason) VALUES(1,'processing')",
    );
    await expect(migration.down(runner)).rejects.toThrow(
      'Resolve or export timeline processing gaps',
    );
    await runner.query('DELETE FROM timeline_event_gap');
    await migration.down(runner);
    expect(
      await runner.query("SELECT to_regclass('timeline_event_gap') AS name"),
    ).toEqual([{ name: null }]);
    expect(
      await runner.query('SELECT tx_hash FROM drep_timeline_event'),
    ).toEqual([{ tx_hash: 'synthetic-undelegation-drep-stake' }]);
  });
});
