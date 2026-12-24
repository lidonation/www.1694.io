import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DRepReplyNotices1797400773000 implements MigrationInterface {
  // delegators_done_at: set once the reply's delegator notices are written (or skipped).
  // Replies already posted are marked done: no backfill.
  // Removing a reply also takes back notices already read, so the notice key index
  // covers read rows too. It still serves the unread-only vote rollback.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE voting_center_drep_reply ADD COLUMN delegators_done_at timestamptz',
    );
    await runner.query(
      'UPDATE voting_center_drep_reply SET delegators_done_at = now()',
    );
    await runner.query(
      `CREATE INDEX voting_center_drep_reply_delegators_pending
      ON voting_center_drep_reply (created_at, id) WHERE delegators_done_at IS NULL`,
    );
    await runner.query('DROP INDEX "ix_notification_dedupe_unread"');
    await runner.query(
      `CREATE INDEX "ix_notification_dedupe" ON notification ("dedupeKey")
      WHERE "dedupeKey" IS NOT NULL`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX "ix_notification_dedupe"');
    await runner.query(
      `CREATE INDEX "ix_notification_dedupe_unread" ON notification ("dedupeKey")
      WHERE "dedupeKey" IS NOT NULL AND NOT "isRead"`,
    );
    await runner.query(
      'ALTER TABLE voting_center_drep_reply DROP COLUMN delegators_done_at',
    );
  }
}
