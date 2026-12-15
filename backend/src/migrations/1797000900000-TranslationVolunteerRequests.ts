import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TranslationVolunteerRequests1797000900000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE translation_volunteer_requests (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        username text NOT NULL CHECK (username COLLATE "C" ~ '^[A-Za-z0-9_.@+-]{1,150}$'),
        locale text NOT NULL CHECK (locale IN ('de', 'ja', 'sw', 'zh', 'vi')),
        submitted_at timestamptz NOT NULL DEFAULT now(),
        reviewed_at timestamptz
      );
      CREATE UNIQUE INDEX translation_volunteer_identity ON translation_volunteer_requests (lower(username COLLATE "C"), locale);
      CREATE INDEX translation_volunteer_pending ON translation_volunteer_requests (submitted_at, id) WHERE reviewed_at IS NULL;
      CREATE TABLE translation_volunteer_quota (
        bucket text PRIMARY KEY,
        window_start timestamptz NOT NULL,
        attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 5)
      );
      CREATE INDEX translation_volunteer_quota_expiry ON translation_volunteer_quota (window_start);
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      LOCK TABLE translation_volunteer_requests IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM translation_volunteer_requests) THEN
          RAISE EXCEPTION 'Archive and remove volunteer requests before reverting this migration';
        END IF;
      END $$;
      DROP TABLE translation_volunteer_quota;
      DROP TABLE translation_volunteer_requests;
    `);
  }
}
