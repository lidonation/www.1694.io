import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoleVoteWalletWitness1797000001000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      `ALTER TABLE voting_center_fee_transaction ADD COLUMN wallet_witness text`,
    );
  }

  async down(runner: QueryRunner) {
    await runner.query(
      `ALTER TABLE voting_center_fee_transaction DROP COLUMN wallet_witness`,
    );
  }
}
