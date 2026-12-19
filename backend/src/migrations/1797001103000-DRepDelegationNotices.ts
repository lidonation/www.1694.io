import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DRepDelegationNotices1797001103000 implements MigrationInterface {
  // How far each DRep's delegation notices reach: the gateway's delegation checkpoint
  // (slot and its epoch) at the last batch. The movements themselves stay in the gateway.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE notification_drep_delegation_cursor (
      drep_id text PRIMARY KEY,
      through_slot bigint NOT NULL CHECK (through_slot >= 0),
      through_epoch integer NOT NULL CHECK (through_epoch >= 0),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE notification_drep_delegation_cursor');
  }
}
