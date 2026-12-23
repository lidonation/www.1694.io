import type { MigrationInterface, QueryRunner } from 'typeorm';

// `content` is the notice's kind, values and links. Rows without it keep their stored text.
const TABLES = [
  'notification',
  'notification_telegram_job',
  'notification_discord_job',
  'notification_signal_job',
];

export class NotificationLanguage1797100001000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Null until the person saves a setting, links a chat or picks a language.
    await runner.query(`ALTER TABLE notification_recipient ADD COLUMN locale text
      CHECK (locale IN ('en','de','ja','sw','vi','zh'))`);
    for (const table of TABLES)
      await runner.query(`ALTER TABLE ${table} ADD COLUMN content jsonb`);
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const table of TABLES)
      await runner.query(`ALTER TABLE ${table} DROP COLUMN content`);
    await runner.query('ALTER TABLE notification_recipient DROP COLUMN locale');
  }
}
