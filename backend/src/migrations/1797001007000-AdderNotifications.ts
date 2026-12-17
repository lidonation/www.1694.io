import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AdderNotifications1797001007000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE notification_adder_delivery (
      id text PRIMARY KEY, digest text NOT NULL, received_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(`CREATE TABLE notification_adder_vote (
      id text PRIMARY KEY, block_hash text NOT NULL, slot bigint NOT NULL,
      drep text NOT NULL, action_id text NOT NULL, vote text NOT NULL
    )`);
    await runner.query(
      'CREATE INDEX notification_adder_vote_slot ON notification_adder_vote (slot)',
    );
    await runner.query(`CREATE TABLE notification_telegram_link (
      recipient text PRIMARY KEY, chat_id text,
      token_hash text UNIQUE, expires_at timestamptz
    )`);
    await runner.query(`CREATE TABLE notification_telegram_job (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      event_id text NOT NULL REFERENCES notification_adder_vote(id) ON DELETE CASCADE,
      chat_id text NOT NULL, message text NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), last_error text,
      claimed_until timestamptz,
      UNIQUE (recipient, event_id)
    )`);
    await runner.query(
      'CREATE INDEX notification_telegram_job_pending ON notification_telegram_job (id) WHERE sent_at IS NULL',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TABLE notification_telegram_job, notification_telegram_link, notification_adder_vote, notification_adder_delivery',
    );
  }
}
