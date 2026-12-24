import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DRepEpochReports1797300785000 implements MigrationInterface {
  // The last closed epoch each DRep was told about, and their directory rank then, which
  // the next report compares with. The figures themselves stay in the gateway.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE notification_drep_epoch_cursor (
      drep_id text PRIMARY KEY,
      through_epoch integer NOT NULL CHECK (through_epoch >= -1),
      rank integer CHECK (rank > 0),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE notification_drep_epoch_cursor');
  }
}
