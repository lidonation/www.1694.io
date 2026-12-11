import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VotingCenterNotices1796426000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE notification
        ADD COLUMN "dedupeKey" text,
        ADD COLUMN epoch integer,
        ADD COLUMN "sourceResponseId" text,
        ADD COLUMN "visibleToDelegatorsOf" text;
      ALTER TABLE notification ADD CONSTRAINT "uq_notification_recipient_dedupe"
        UNIQUE (recipient, "dedupeKey");
      CREATE INDEX "ix_notification_dedupe_unread" ON notification ("dedupeKey")
        WHERE "dedupeKey" IS NOT NULL AND NOT "isRead";
      CREATE INDEX "ix_notification_response_unread" ON notification ("sourceResponseId")
        WHERE "sourceResponseId" IS NOT NULL AND NOT "isRead";
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DELETE FROM notification WHERE "dedupeKey" IS NOT NULL;
      ALTER TABLE notification DROP COLUMN "dedupeKey", DROP COLUMN epoch,
        DROP COLUMN "sourceResponseId", DROP COLUMN "visibleToDelegatorsOf";
    `);
  }
}
