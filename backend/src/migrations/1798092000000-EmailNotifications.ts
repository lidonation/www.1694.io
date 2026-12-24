import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Email as a personal notification channel (#768). */
export class EmailNotifications1798092000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // `address` is verified and in lower case. A pending confirmation keeps only its token's hash;
    // the unsubscribe IDs are signed before they are put in a message.
    await runner.query(`CREATE TABLE notification_email_link (
      recipient text PRIMARY KEY,
      address text, unsubscribe_id uuid UNIQUE,
      pending_address text, pending_unsubscribe_id uuid UNIQUE,
      token_hash text UNIQUE, expires_at timestamptz,
      daily boolean NOT NULL DEFAULT false, daily_until timestamptz,
      disabled_reason text CHECK (disabled_reason IN ('bounced','complained')),
      CONSTRAINT notification_email_link_verified CHECK ((address IS NULL) = (unsubscribe_id IS NULL))
    )`);
    await runner.query(
      'CREATE INDEX notification_email_link_address ON notification_email_link (address)',
    );
    await runner.query(
      'CREATE INDEX notification_email_link_pending ON notification_email_link (pending_address)',
    );
    // The shape of the other channels' queues, plus the daily summary a message went out in.
    await runner.query(`CREATE TABLE notification_email_job (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      event_id text REFERENCES notification_adder_vote(id) ON DELETE CASCADE,
      notice_key text, source_response_id text,
      event text NOT NULL DEFAULT 'followed-drep-vote',
      address text NOT NULL, message text NOT NULL, content jsonb,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), last_error text,
      claimed_until timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      digest_id bigint REFERENCES notification_email_job(id) ON DELETE CASCADE,
      UNIQUE (recipient, event_id),
      CONSTRAINT notification_email_job_source CHECK ((event_id IS NULL) <> (notice_key IS NULL)),
      CONSTRAINT notification_email_job_notice UNIQUE (recipient, notice_key)
    )`);
    await runner.query(
      'CREATE INDEX notification_email_job_pending ON notification_email_job (id) WHERE sent_at IS NULL',
    );
    await runner.query(
      'CREATE INDEX notification_email_job_destination ON notification_email_job (address)',
    );
    await runner.query(
      'CREATE INDEX notification_email_job_digest ON notification_email_job (digest_id) WHERE digest_id IS NOT NULL',
    );
    // Confirmations sent in the last day, to limit them. Addresses are kept as keyed hashes.
    await runner.query(`CREATE TABLE notification_email_confirmation (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      address_hash text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now()
    )`);
    // Addresses that bounced or complained, as keyed hashes: they cannot be connected again.
    await runner.query(`CREATE TABLE notification_email_block (
      address_hash text PRIMARY KEY,
      reason text NOT NULL CHECK (reason IN ('bounced','complained')),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TABLE notification_email_block, notification_email_confirmation, notification_email_job, notification_email_link',
    );
  }
}
