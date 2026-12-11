import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PersistentBallot1796426100000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`CREATE TABLE voting_center_ballot (
      role text NOT NULL,
      credential text NOT NULL,
      action text NOT NULL,
      choice text NOT NULL CHECK (choice IN ('yes','no','abstain')),
      rationale jsonb,
      include_survey boolean NOT NULL,
      in_ballot boolean NOT NULL,
      removed_reason text CHECK (removed_reason IN ('closed','enacted','dropped','draft_deleted')),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (role, credential, action)
    )`);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE voting_center_ballot');
  }
}
