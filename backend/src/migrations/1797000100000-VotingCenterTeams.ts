import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VotingCenterTeams1797000100000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE voting_center_team (
        network text NOT NULL CHECK (network IN ('mainnet', 'preprod', 'preview')),
        role text NOT NULL CHECK (role IN ('drep', 'committee')),
        credential text NOT NULL,
        approvals_required integer NOT NULL DEFAULT 1 CHECK (approvals_required > 0),
        PRIMARY KEY (network, role, credential)
      );
      CREATE TABLE voting_center_team_member (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        subject text NOT NULL,
        roles text[] NOT NULL CHECK (
          cardinality(roles) > 0 AND roles <@ ARRAY['drafter', 'approver', 'signer']::text[]
        ),
        PRIMARY KEY (network, role, credential, subject),
        FOREIGN KEY (network, role, credential) REFERENCES voting_center_team ON DELETE CASCADE
      );
      CREATE TABLE voting_center_team_draft (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        action text NOT NULL,
        snapshot jsonb NOT NULL,
        PRIMARY KEY (network, role, credential, action),
        FOREIGN KEY (network, role, credential) REFERENCES voting_center_team ON DELETE CASCADE
      );
      CREATE TABLE voting_center_team_draft_version (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        action text NOT NULL,
        version integer NOT NULL CHECK (version > 0),
        snapshot jsonb NOT NULL,
        PRIMARY KEY (network, role, credential, action, version),
        FOREIGN KEY (network, role, credential, action) REFERENCES voting_center_team_draft ON DELETE CASCADE
      );
      CREATE TABLE voting_center_team_signing (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        action text NOT NULL,
        tx_id text NOT NULL CHECK (tx_id ~ '^[0-9a-f]{64}$'),
        state text NOT NULL DEFAULT 'collecting' CHECK (state IN ('collecting', 'discarded')),
        PRIMARY KEY (network, role, credential, action, tx_id),
        FOREIGN KEY (network, role, credential, action) REFERENCES voting_center_team_draft ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX voting_center_team_one_collecting_tx
        ON voting_center_team_signing (network, role, credential, action)
        WHERE state = 'collecting';
      CREATE TABLE voting_center_team_draft_event (
        network text NOT NULL,
        role text NOT NULL,
        credential text NOT NULL,
        action text NOT NULL,
        revision integer NOT NULL CHECK (revision > 0),
        subject text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('save', 'request-approval', 'approve', 'request-changes')),
        recorded_at timestamptz NOT NULL,
        PRIMARY KEY (network, role, credential, action, revision),
        FOREIGN KEY (network, role, credential, action) REFERENCES voting_center_team_draft ON DELETE CASCADE
      );
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TABLE voting_center_team_draft_event, voting_center_team_signing,
        voting_center_team_draft_version, voting_center_team_draft,
        voting_center_team_member, voting_center_team
    `);
  }
}
