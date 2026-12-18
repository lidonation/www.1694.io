import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NotificationPreferences1797001015000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // No row means the default: every available event is delivered to every linked channel.
    await runner.query(`CREATE TABLE notification_preference (
      recipient text NOT NULL,
      event text NOT NULL,
      channel text NOT NULL,
      enabled boolean NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (recipient, event, channel)
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE notification_preference');
  }
}
