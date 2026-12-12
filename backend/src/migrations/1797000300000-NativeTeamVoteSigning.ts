import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NativeTeamVoteSigning1797000300000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE voting_center_team_signing
        ADD COLUMN unsigned_tx text,
        ADD COLUMN script_hash text,
        ADD COLUMN funding_key_hash text,
        ADD COLUMN expires_slot bigint,
        ADD COLUMN draft_revision integer,
        ADD CONSTRAINT voting_center_native_team_session_fields CHECK (
          (unsigned_tx IS NULL AND script_hash IS NULL AND funding_key_hash IS NULL AND expires_slot IS NULL AND draft_revision IS NULL)
          OR (unsigned_tx IS NOT NULL AND script_hash ~ '^[0-9a-f]{56}$'
            AND script_hash IS NOT NULL AND funding_key_hash ~ '^[0-9a-f]{56}$'
            AND funding_key_hash IS NOT NULL AND expires_slot IS NOT NULL AND draft_revision IS NOT NULL)
        );
      CREATE TABLE voting_center_team_witness (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        action text NOT NULL,
        tx_id text NOT NULL,
        key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{56}$'),
        witness text NOT NULL,
        PRIMARY KEY (network, role, credential, action, tx_id, key_hash),
        FOREIGN KEY (network, role, credential, action, tx_id) REFERENCES voting_center_team_signing ON DELETE CASCADE
      );
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TABLE voting_center_team_witness;
      ALTER TABLE voting_center_team_signing DROP CONSTRAINT voting_center_native_team_session_fields,
        DROP COLUMN unsigned_tx, DROP COLUMN script_hash, DROP COLUMN funding_key_hash,
        DROP COLUMN expires_slot, DROP COLUMN draft_revision;
    `);
  }
}
