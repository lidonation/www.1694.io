import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SignalNotifications1797001107000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Only the verified Signal account ID is kept; a pending link code is kept as its hash.
    await runner.query(`CREATE TABLE notification_signal_link (
      recipient text PRIMARY KEY, account_id text,
      code_hash text UNIQUE, expires_at timestamptz
    )`);
    // The same shape the Telegram and Discord queues reached in GovernanceActionNotices.
    await runner.query(`CREATE TABLE notification_signal_job (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      event_id text REFERENCES notification_adder_vote(id) ON DELETE CASCADE,
      notice_key text, source_response_id text,
      event text NOT NULL DEFAULT 'followed-drep-vote',
      account_id text NOT NULL, message text NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), last_error text,
      claimed_until timestamptz,
      UNIQUE (recipient, event_id),
      CONSTRAINT notification_signal_job_source CHECK ((event_id IS NULL) <> (notice_key IS NULL)),
      CONSTRAINT notification_signal_job_notice UNIQUE (recipient, notice_key)
    )`);
    await runner.query(
      'CREATE INDEX notification_signal_job_pending ON notification_signal_job (id) WHERE sent_at IS NULL',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TABLE notification_signal_job, notification_signal_link',
    );
  }
}
