import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VotingCenterTeamMembership1797000200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE voting_center_team_signer (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        subject text NOT NULL,
        key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{56}$'),
        PRIMARY KEY (network, role, credential, key_hash),
        FOREIGN KEY (network, role, credential, subject) REFERENCES voting_center_team_member ON DELETE CASCADE
      );
      CREATE INDEX voting_center_team_signer_subject ON voting_center_team_signer (network, role, credential, subject);
      CREATE TABLE voting_center_team_proof (
        id uuid PRIMARY KEY,
        network text NOT NULL CHECK (network IN ('mainnet', 'preview', 'preprod')),
        credential text NOT NULL,
        subject text NOT NULL,
        session_hash text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('drep', 'stake', 'payment')),
        identifier text NOT NULL,
        message text NOT NULL,
        expires_at timestamptz NOT NULL,
        UNIQUE (network, credential, subject, session_hash, kind, identifier)
      );
      CREATE INDEX voting_center_team_proof_expiry ON voting_center_team_proof (expires_at);
      CREATE INDEX voting_center_team_proof_subject ON voting_center_team_proof (subject, expires_at);
      CREATE TABLE voting_center_team_invitation (
        id uuid PRIMARY KEY,
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        subject text NOT NULL,
        roles text[] NOT NULL CHECK (cardinality(roles) > 0 AND roles <@ ARRAY['drafter', 'approver']::text[]),
        invited_by text NOT NULL,
        expires_at timestamptz NOT NULL,
        accepted_at timestamptz,
        FOREIGN KEY (network, role, credential) REFERENCES voting_center_team ON DELETE CASCADE
      );
      CREATE INDEX voting_center_team_invitation_subject ON voting_center_team_invitation (network, role, credential, subject);
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      `DROP TABLE voting_center_team_invitation, voting_center_team_proof, voting_center_team_signer`,
    );
  }
}
