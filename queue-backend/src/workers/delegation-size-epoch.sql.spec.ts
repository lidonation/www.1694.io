import { describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { RECORD_DREP_EPOCH_SQL } from './drep-analytics-epoch';
const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('delegation band epoch capture', () => {
  it('uses inclusive edges, excludes automatic options, freezes first complete snapshot and refuses partial/ambiguous data', async () => {
    const db = await new DataSource({ type: 'postgres', url }).initialize();
    const r = db.createQueryRunner();
    try {
      await r.query(`CREATE TEMP TABLE dreps (active boolean,retired boolean);
        CREATE TEMP TABLE drep_delegators (stake_address text,drep_id text,amount_lovelace bigint);
        CREATE TEMP TABLE drep_analytics_epoch (epoch_no int PRIMARY KEY,registered_dreps int,active_dreps int,counts_observed_at timestamptz,delegating_addresses int,delegators_observed_at timestamptz);
        CREATE TEMP TABLE delegation_size_bands (id text,ordinal int,lower_lovelace bigint,upper_lovelace bigint);
        CREATE TEMP TABLE delegation_size_epochs (epoch_no int PRIMARY KEY,observed_at timestamptz,bands jsonb);
        INSERT INTO delegation_size_bands VALUES ('under500',0,0,500000000),('500to10k',1,500000000,10000000000),('10kto100k',2,10000000000,100000000000),('100kto1m',3,100000000000,1000000000000),('1mandmore',4,1000000000000,NULL);
        INSERT INTO dreps VALUES (true,false);
        INSERT INTO drep_delegators VALUES ('a','A',499999999),('b','A',500000000),('c','A',10000000000),('d','A',100000000000),('e','A',1000000000000),('auto','drep_always_abstain',100);`);
      await r.query(RECORD_DREP_EPOCH_SQL, [100, false]);
      expect(await r.query('SELECT * FROM delegation_size_epochs')).toEqual([]);
      await r.query(RECORD_DREP_EPOCH_SQL, [100, true]);
      const [snapshot] = (await r.query(
        'SELECT bands FROM delegation_size_epochs',
      )) as { bands: { addresses: number; lovelace: string }[] }[];
      expect(snapshot.bands.map((b) => b.addresses)).toEqual([1, 1, 1, 1, 1]);
      expect(snapshot.bands.reduce((n, b) => n + BigInt(b.lovelace), 0n)).toBe(
        1110999999999n,
      );
      await r.query("INSERT INTO drep_delegators VALUES ('later','A',1)");
      await r.query(RECORD_DREP_EPOCH_SQL, [100, true]);
      expect(
        (await r.query('SELECT bands FROM delegation_size_epochs'))[0],
      ).toEqual(snapshot);
      await r.query("INSERT INTO drep_delegators VALUES ('a','B',1)");
      await r.query(RECORD_DREP_EPOCH_SQL, [101, true]);
      expect(
        await r.query('SELECT epoch_no FROM delegation_size_epochs'),
      ).toEqual([{ epoch_no: 100 }]);
      await r.query(
        "DELETE FROM drep_delegators WHERE drep_id='B'; INSERT INTO drep_delegators VALUES ('invalid','A',-1)",
      );
      await r.query(RECORD_DREP_EPOCH_SQL, [102, true]);
      expect(
        await r.query('SELECT epoch_no FROM delegation_size_epochs'),
      ).toEqual([{ epoch_no: 100 }]);
    } finally {
      await r.release();
      await db.destroy();
    }
  });
});
