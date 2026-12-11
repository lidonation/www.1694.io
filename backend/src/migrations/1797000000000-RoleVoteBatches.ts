import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoleVoteBatches1797000000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE voting_center_fee_transaction ADD COLUMN role_batch_id uuid,
        ADD COLUMN role_batch_size integer CHECK (role_batch_size BETWEEN 1 AND 100);
      CREATE INDEX voting_center_fee_role_batch ON voting_center_fee_transaction
        (role, credential, role_batch_id) WHERE role_batch_id IS NOT NULL;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP INDEX voting_center_fee_role_batch;
      ALTER TABLE voting_center_fee_transaction DROP COLUMN role_batch_id, DROP COLUMN role_batch_size;
    `);
  }
}
