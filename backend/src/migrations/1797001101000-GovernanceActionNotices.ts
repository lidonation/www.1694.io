import type { MigrationInterface, QueryRunner } from 'typeorm';

const JOBS = ['notification_telegram_job', 'notification_discord_job'];

export class GovernanceActionNotices1797001101000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Identities that verified a governance session and read their inbox. Action notices
    // go only to these; nobody is registered from a request parameter.
    await runner.query(`CREATE TABLE notification_recipient (
      recipient text PRIMARY KEY, role text NOT NULL, credential text NOT NULL,
      seen_at timestamptz NOT NULL DEFAULT now()
    )`);
    // One row per action and stage once its notices were written, so a recipient who
    // registers later is never sent an old action, and every stage is produced once.
    await runner.query(`CREATE TABLE notification_action_receipt (
      action_id text NOT NULL, stage text NOT NULL CHECK (stage IN ('opened', 'survey', 'final-epoch', 'final-day')),
      produced_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (action_id, stage)
    )`);
    for (const job of JOBS) {
      // A chat job now carries either an Adder vote (event_id) or a Voting Center notice
      // (notice_key, the notice's dedupe key, and the counted response it came from, so a
      // rollback finds it), and the preference event it belongs to.
      await runner.query(`ALTER TABLE ${job}
        ALTER COLUMN event_id DROP NOT NULL,
        ADD COLUMN notice_key text,
        ADD COLUMN source_response_id text,
        ADD COLUMN event text NOT NULL DEFAULT 'followed-drep-vote',
        ADD CONSTRAINT ${job}_source CHECK ((event_id IS NULL) <> (notice_key IS NULL)),
        ADD CONSTRAINT ${job}_notice UNIQUE (recipient, notice_key)`);
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const job of JOBS) {
      await runner.query(`DELETE FROM ${job} WHERE event_id IS NULL`);
      await runner.query(`ALTER TABLE ${job}
        DROP CONSTRAINT ${job}_notice, DROP CONSTRAINT ${job}_source,
        DROP COLUMN event, DROP COLUMN source_response_id, DROP COLUMN notice_key,
        ALTER COLUMN event_id SET NOT NULL`);
    }
    await runner.query(
      'DROP TABLE notification_action_receipt, notification_recipient',
    );
  }
}
