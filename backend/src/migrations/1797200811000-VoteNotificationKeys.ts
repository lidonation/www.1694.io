import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Moves the hourly vote notifications to the queue backend (#811). Each one gets a key,
 * unique per recipient, and the check refuses rows without one. A backend pod of the
 * previous release cannot write any more while the release rolls out, so the two
 * versions never notify the same vote. The old watermark table goes with it.
 *
 * Rows newer than the watermark come from a run that did not finish; the first queue run
 * writes them again, with keys.
 */
export class VoteNotificationKeys1797200811000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE notification, synctime IN ACCESS EXCLUSIVE MODE;
      CREATE TABLE notification_vote_watermark (
        id boolean PRIMARY KEY DEFAULT true CHECK (id),
        through timestamptz NOT NULL
      );
      INSERT INTO notification_vote_watermark (through)
        SELECT "lastSyncTime"::timestamptz FROM synctime
        WHERE "lastSyncTime" ~ '^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z$' ORDER BY id LIMIT 1;
      DELETE FROM notification WHERE content->>'kind' = 'proposalVote'
        AND "createdAt" AT TIME ZONE 'UTC' > (SELECT through FROM notification_vote_watermark);
      DROP TABLE synctime;
      ALTER TABLE notification ADD COLUMN "voteKey" text;
      UPDATE notification SET "voteKey" = 'before-keys:' || id
        WHERE content->>'kind' = 'proposalVote';
      ALTER TABLE notification ADD CONSTRAINT ck_notification_vote_key
        CHECK (content->>'kind' IS DISTINCT FROM 'proposalVote' OR "voteKey" IS NOT NULL);
      ALTER TABLE notification ADD CONSTRAINT uq_notification_recipient_vote
        UNIQUE (recipient, "voteKey");
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE synctime (
        id SERIAL NOT NULL PRIMARY KEY,
        "lastSyncTime" character varying
      );
      INSERT INTO synctime ("lastSyncTime")
        SELECT to_char(through AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        FROM notification_vote_watermark;
      DROP TABLE notification_vote_watermark;
      ALTER TABLE notification DROP CONSTRAINT ck_notification_vote_key;
      ALTER TABLE notification DROP CONSTRAINT uq_notification_recipient_vote;
      ALTER TABLE notification DROP COLUMN "voteKey";
    `);
  }
}
