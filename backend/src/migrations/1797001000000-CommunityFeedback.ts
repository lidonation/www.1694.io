import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommunityFeedback1797001000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE community_feedback_receipt (
        project text NOT NULL,
        id uuid NOT NULL,
        kind text NOT NULL CHECK (kind IN ('bug', 'feature')),
        fingerprint text NOT NULL,
        state text NOT NULL CHECK (state IN ('checking', 'retryable', 'confirmed')),
        iid integer CHECK (iid > 0),
        last_checked_at timestamptz NOT NULL DEFAULT statement_timestamp(),
        PRIMARY KEY (project, id),
        UNIQUE (project, iid),
        CHECK ((state = 'confirmed') = (iid IS NOT NULL))
      );
      CREATE TABLE community_feedback_quota (
        bucket text PRIMARY KEY,
        window_start timestamptz NOT NULL,
        attempts integer NOT NULL CHECK (attempts > 0)
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE community_feedback_quota, community_feedback_receipt`,
    );
  }
}
