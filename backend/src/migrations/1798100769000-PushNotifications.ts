import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PushNotifications1798100769000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // One row per browser. `sealed` is its push address and keys, encrypted by the app.
    await runner.query(`CREATE TABLE notification_push_link (
      recipient text NOT NULL, subscription_id text NOT NULL,
      sealed text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (recipient, subscription_id)
    )`);
    await runner.query(
      'CREATE INDEX notification_push_link_subscription ON notification_push_link (subscription_id)',
    );
    // The shape of the other chat queues, but each of a recipient's browsers gets a job.
    await runner.query(`CREATE TABLE notification_push_job (
      id bigserial PRIMARY KEY, recipient text NOT NULL,
      event_id text REFERENCES notification_adder_vote(id) ON DELETE CASCADE,
      notice_key text, source_response_id text,
      event text NOT NULL DEFAULT 'followed-drep-vote',
      subscription_id text NOT NULL, message text NOT NULL, content jsonb,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(), last_error text,
      claimed_until timestamptz,
      CONSTRAINT notification_push_job_vote UNIQUE (recipient, event_id, subscription_id),
      CONSTRAINT notification_push_job_source CHECK ((event_id IS NULL) <> (notice_key IS NULL)),
      CONSTRAINT notification_push_job_notice UNIQUE (recipient, notice_key, subscription_id)
    )`);
    await runner.query(
      'CREATE INDEX notification_push_job_pending ON notification_push_job (id) WHERE sent_at IS NULL',
    );
    await runner.query(
      'CREATE INDEX notification_push_job_destination ON notification_push_job (subscription_id)',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'DROP TABLE notification_push_job, notification_push_link',
    );
  }
}
