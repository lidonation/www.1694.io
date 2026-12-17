import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NotificationSubscriptions1797001006000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE notification_subscription (
      recipient text NOT NULL,
      drep text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (recipient, drep)
    )`);
    await runner.query(
      'CREATE INDEX notification_subscription_drep ON notification_subscription (drep)',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE notification_subscription');
  }
}
