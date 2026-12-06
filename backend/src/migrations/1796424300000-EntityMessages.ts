import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityMessages1796424300000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE entity_claims ADD COLUMN message_locale text NOT NULL DEFAULT 'en'
        CHECK (message_locale IN ('en','de','ja','sw','vi','zh'));
      ALTER TABLE entity_disputes ADD COLUMN message_locale text NOT NULL DEFAULT 'en'
        CHECK (message_locale IN ('en','de','ja','sw','vi','zh'));
      CREATE TABLE entity_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        template_key text NOT NULL,
        template_values jsonb NOT NULL CHECK (jsonb_typeof(template_values) = 'object'),
        recipient_kind text NOT NULL CHECK (recipient_kind IN ('claim','manager','dispute')),
        recipient_reference text NOT NULL,
        recipient_email text NOT NULL,
        locale text NOT NULL CHECK (locale IN ('en','de','ja','sw','vi','zh')),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        sent_at timestamptz,
        attempts integer NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        last_failure_code text CHECK (last_failure_code IN ('smtp_failed','invalid_message'))
      );
      CREATE INDEX entity_messages_pending ON entity_messages (next_attempt_at, id)
        WHERE sent_at IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TABLE entity_messages;
      ALTER TABLE entity_disputes DROP COLUMN message_locale;
      ALTER TABLE entity_claims DROP COLUMN message_locale;
    `);
  }
}
