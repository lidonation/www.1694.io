import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VotingCenterFees1796425300000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE voting_center_fee_transaction (
        tx_hash text PRIMARY KEY,
        credential text NOT NULL,
        role text NOT NULL CHECK (role IN ('drep', 'delegator')),
        mode text NOT NULL CHECK (mode IN ('sponsored', 'self-pay')),
        unsigned_tx text NOT NULL,
        expires_slot bigint NOT NULL,
        wallet_signers text[] NOT NULL,
        fee_inputs text[] NOT NULL,
        platform_key text,
        state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'pending', 'submitted', 'confirmed', 'rejected'))
      );
      CREATE INDEX voting_center_fee_quota ON voting_center_fee_transaction (role, credential)
        WHERE mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed');
      CREATE INDEX voting_center_fee_input_reservations ON voting_center_fee_transaction USING gin (fee_inputs)
        WHERE mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed');
      CREATE INDEX voting_center_fee_draft_expiry ON voting_center_fee_transaction (expires_slot)
        WHERE state = 'draft';
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE voting_center_fee_transaction');
  }
}
