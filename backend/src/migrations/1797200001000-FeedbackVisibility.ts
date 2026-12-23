import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Whether GitLab shows the issue to everyone. Existing rows start as private
 * and are corrected by the next totals refresh.
 */
export class FeedbackVisibility1797200001000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE community_feedback_receipt ADD COLUMN is_public boolean NOT NULL DEFAULT false`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE community_feedback_receipt DROP COLUMN is_public`,
    );
  }
}
