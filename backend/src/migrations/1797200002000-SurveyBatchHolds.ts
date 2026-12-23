import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Survey batches hold platform inputs beside sponsored transactions, under a role no wallet has. */
export class SurveyBatchHolds1797200002000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator', 'spo', 'committee', 'stakeholder', 'keyholder', 'survey_batch'));
    `);
  }

  async down(queryRunner: QueryRunner) {
    // Earlier code waits one batch lifetime after start, so it does not need these rows.
    await queryRunner.query(`
      DELETE FROM voting_center_fee_transaction WHERE role = 'survey_batch';
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator', 'spo', 'committee', 'stakeholder', 'keyholder'));
    `);
  }
}
