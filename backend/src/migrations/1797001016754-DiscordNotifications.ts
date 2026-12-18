import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DiscordNotifications1797001016754 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Only the Discord user ID is kept; OAuth2 codes and access tokens never are.
    await runner.query(`CREATE TABLE notification_discord_link (
      recipient text PRIMARY KEY, user_id text,
      state_hash text UNIQUE, expires_at timestamptz
    )`);
    await runner.query(`CREATE TABLE notification_discord_job (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      event_id text NOT NULL REFERENCES notification_adder_vote(id) ON DELETE CASCADE,
      user_id text NOT NULL, message text NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), last_error text,
      claimed_until timestamptz,
      UNIQUE (recipient, event_id)
    )`);
    await runner.query(
      'CREATE INDEX notification_discord_job_pending ON notification_discord_job (id) WHERE sent_at IS NULL',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TABLE notification_discord_job, notification_discord_link',
    );
  }
}
