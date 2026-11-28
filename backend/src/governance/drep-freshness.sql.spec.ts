import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { DREP_FRESHNESS_SQL } from './drep-freshness';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'DRep freshness aggregate (disposable PostgreSQL)',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await runner.query(`CREATE TEMP TABLE dreps (drep_id text, snapshot_epoch_no integer, updated_at timestamptz);
      CREATE TEMP TABLE sync_state (key text PRIMARY KEY, last_processed_id bigint DEFAULT 0, updated_at timestamptz);`);
    });
    beforeEach(async () => {
      await runner.query('TRUNCATE dreps, sync_state');
    });
    afterAll(async () => {
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
    });
    it('uses the completion marker, never recent partial row updates, and the oldest stored epoch', async () => {
      await runner.query(`INSERT INTO dreps VALUES ('a', 600, now()), ('b', 598, now());
      INSERT INTO sync_state VALUES ('unrelated', 0, now()), ('dreps:last-success', 0, '2026-11-20T10:00:00Z');`);
      const [row] = await runner.query(DREP_FRESHNESS_SQL);
      expect(row).toEqual({
        updated_at: new Date('2026-11-20T10:00:00Z'),
        epoch: 598,
      });
      await runner.query(`UPDATE dreps SET updated_at = now();`);
      expect((await runner.query(DREP_FRESHNESS_SQL))[0]).toEqual(row);
    });
    it('does not invent zero or a timestamp for empty, uninitialized or incomplete snapshots', async () => {
      expect((await runner.query(DREP_FRESHNESS_SQL))[0]).toEqual({
        updated_at: null,
        epoch: null,
      });
      await runner.query(
        `INSERT INTO dreps VALUES ('a', 600, now()), ('b', NULL, now());`,
      );
      expect((await runner.query(DREP_FRESHNESS_SQL))[0]).toEqual({
        updated_at: null,
        epoch: null,
      });
    });
    it('rolls back an uncommitted completion marker', async () => {
      await runner.startTransaction();
      await runner.query(
        `INSERT INTO sync_state VALUES ('dreps:last-success', 0, clock_timestamp());`,
      );
      await runner.rollbackTransaction();
      expect((await runner.query(DREP_FRESHNESS_SQL))[0].updated_at).toBeNull();
    });
  },
);
