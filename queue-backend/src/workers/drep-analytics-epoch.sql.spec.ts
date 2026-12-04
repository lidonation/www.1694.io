import { describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { RECORD_DREP_EPOCH_SQL } from './drep-analytics-epoch';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('DRep analytics epoch writer (PostgreSQL)', () => {
  it('preserves first observations and fills a missing count only after reconciliation', async () => {
    const db = await new DataSource({ type: 'postgres', url }).initialize();
    const runner = db.createQueryRunner();
    try {
      await runner.query(`CREATE TEMP TABLE dreps (active boolean, retired boolean);
        CREATE TEMP TABLE drep_delegators (stake_address text,drep_id text,amount_lovelace bigint);
        CREATE TEMP TABLE drep_analytics_epoch (
          epoch_no integer PRIMARY KEY, registered_dreps integer, active_dreps integer,
          counts_observed_at timestamptz, delegating_addresses integer,
          delegators_observed_at timestamptz);
        INSERT INTO dreps VALUES (true, false), (true, true), (false, false);
        CREATE TEMP TABLE delegation_size_bands (id text,ordinal int,lower_lovelace bigint,upper_lovelace bigint);
        CREATE TEMP TABLE delegation_size_epochs (epoch_no int PRIMARY KEY,observed_at timestamptz,bands jsonb);
        INSERT INTO drep_delegators(stake_address) VALUES ('a'), ('a'), ('b');`);
      await runner.query(RECORD_DREP_EPOCH_SQL, [100, false]);
      expect(
        await runner.query(
          'SELECT delegating_addresses FROM drep_analytics_epoch',
        ),
      ).toEqual([{ delegating_addresses: null }]);
      await runner.query('INSERT INTO dreps VALUES (true, false)');
      await runner.query(RECORD_DREP_EPOCH_SQL, [100, true]);
      await runner.query(
        "INSERT INTO drep_delegators(stake_address) VALUES ('c')",
      );
      await runner.query(RECORD_DREP_EPOCH_SQL, [100, true]);
      expect(
        await runner.query(`SELECT epoch_no, registered_dreps, active_dreps, delegating_addresses
        FROM drep_analytics_epoch`),
      ).toEqual([
        {
          epoch_no: 100,
          registered_dreps: 3,
          active_dreps: 1,
          delegating_addresses: 2,
        },
      ]);
    } finally {
      await runner.release();
      await db.destroy();
    }
  });
});
