import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddTreasuryHistory1796218000000 } from '../migrations/1796218000000-AddTreasuryHistory';

const url =
  process.env.QUOTA_TEST_DB_URL ?? process.env.METRICS_TEST_DATABASE_URL;

describe.skipIf(!url)('treasury history schema on PostgreSQL', () => {
  const schema = `treasury_schema_${randomUUID().replaceAll('-', '')}`;
  const migration = new AddTreasuryHistory1796218000000();
  let db: DataSource;
  let runner: QueryRunner;

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
    await migration.up(runner);
  });

  afterAll(async () => {
    await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });

  it('keeps identical epoch numbers separate by network and prevents orphan flows and freshness', async () => {
    await runner.query(`INSERT INTO treasury_epochs
      (network, epoch, treasury, reserves, fees, deposits_stake, deposits_drep,
       deposits_proposal, withdrawals_paid, withdrawals_unpaid, incomplete_reason, read_at)
      VALUES ('mainnet', 209, 9007199254740993, 2, 3, 4, 0, 0, 0, 0, 'missing_opening', now()),
             ('preview', 209, 5, 6, 7, 8, 9, 10, 0, 0, 'missing_opening', now())`);
    expect(
      await runner.query(
        'SELECT network, treasury::text FROM treasury_epochs ORDER BY network',
      ),
    ).toEqual([
      { network: 'mainnet', treasury: '9007199254740993' },
      { network: 'preview', treasury: '5' },
    ]);
    await expect(
      runner.query(
        `INSERT INTO treasury_history_sync VALUES ('preview', 210, now())`,
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      runner.query(`INSERT INTO treasury_movements
      (network, epoch, kind, reference, amount, tx_hash, occurred_at)
      VALUES ('mainnet', 210, 'pot_transfer', 'ref', -2, repeat('a', 64), now())`),
    ).rejects.toThrow(/foreign key/);
    await expect(
      runner.query(`UPDATE treasury_epochs SET incomplete_reason=NULL`),
    ).rejects.toThrow(/check constraint/);
    await expect(
      runner.query(`UPDATE treasury_epochs SET income_fees=1`),
    ).rejects.toThrow(/check constraint/);
    await runner.query(`UPDATE treasury_epochs SET incomplete_reason=NULL, treasury_delta=3,
      income_fees=1, income_reserves=2 WHERE network='preview'`);
    expect(
      await runner.query(
        `SELECT complete, income_derived FROM treasury_epochs ORDER BY network`,
      ),
    ).toEqual([
      { complete: false, income_derived: false },
      { complete: true, income_derived: true },
    ]);
  });

  it('can be rolled back and reapplied without leaving tables behind', async () => {
    await migration.down(runner);
    expect(
      await runner.query(`SELECT to_regclass('treasury_epochs') AS epochs,
      to_regclass('treasury_movements') AS movements,
      to_regclass('treasury_history_sync') AS freshness`),
    ).toEqual([{ epochs: null, movements: null, freshness: null }]);
    await migration.up(runner);
    expect(await runner.query('SELECT * FROM treasury_epochs')).toEqual([]);
  });
});
