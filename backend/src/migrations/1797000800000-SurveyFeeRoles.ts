import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SurveyFeeRoles1797000800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator', 'spo', 'committee', 'stakeholder', 'keyholder')),
        ADD CONSTRAINT voting_center_fee_transaction_keyholder_pay_check
          CHECK (role <> 'keyholder' OR mode = 'self-pay');
    `);
  }

  async down(queryRunner: QueryRunner) {
    // Refuse to roll back over survey rows rather than erase transaction records.
    await queryRunner.query(`
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_keyholder_pay_check,
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator', 'spo', 'committee'));
    `);
  }
}
