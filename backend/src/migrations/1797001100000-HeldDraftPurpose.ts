import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Marks a kept draft that is not part of a vote plan, so a vote plan's rebuild
 * leaves it in place and a DRep keeps at most one profile update at a time.
 */
export class HeldDraftPurpose1797001100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE voting_center_fee_transaction ADD COLUMN held_purpose text
        CHECK (held_purpose IN ('drep_update'));
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE voting_center_fee_transaction DROP COLUMN held_purpose;
    `);
  }
}
