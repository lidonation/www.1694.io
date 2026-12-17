import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetUpstreamVoterSync1797001010000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE budget_upstream_source
        ADD COLUMN ballot_voting jsonb,
        ADD COLUMN voter_sync jsonb;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE budget_upstream_source DROP COLUMN voter_sync, DROP COLUMN ballot_voting;
    `);
  }
}
