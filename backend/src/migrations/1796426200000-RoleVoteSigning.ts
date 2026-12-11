import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Pool and committee votes are kept as drafts until their offline signature arrives (spec 25 §7.4). */
export class RoleVoteSigning1796426200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator', 'spo', 'committee')),
        ADD COLUMN offline_signer text,
        ADD COLUMN offline_witness text,
        ADD CONSTRAINT voting_center_fee_transaction_offline_check
          CHECK (offline_witness IS NULL OR offline_signer IS NOT NULL);
      CREATE INDEX voting_center_fee_held_inputs ON voting_center_fee_transaction USING gin (fee_inputs)
        WHERE mode = 'sponsored' AND state = 'draft' AND offline_signer IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP INDEX voting_center_fee_held_inputs;
      DELETE FROM voting_center_fee_transaction WHERE role IN ('spo', 'committee');
      ALTER TABLE voting_center_fee_transaction
        DROP CONSTRAINT voting_center_fee_transaction_offline_check,
        DROP COLUMN offline_witness,
        DROP COLUMN offline_signer,
        DROP CONSTRAINT voting_center_fee_transaction_role_check,
        ADD CONSTRAINT voting_center_fee_transaction_role_check
          CHECK (role IN ('drep', 'delegator'));
    `);
  }
}
