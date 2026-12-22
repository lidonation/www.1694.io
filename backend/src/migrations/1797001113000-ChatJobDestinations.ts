import type { MigrationInterface, QueryRunner } from 'typeorm';

const JOBS = [
  ['notification_telegram_job', 'chat_id'],
  ['notification_discord_job', 'user_id'],
  ['notification_signal_job', 'account_id'],
] as const;

export class ChatJobDestinations1797001113000 implements MigrationInterface {
  // Delivery looks up what each chat was already told before every batch.
  async up(runner: QueryRunner): Promise<void> {
    for (const [job, destination] of JOBS)
      await runner.query(
        `CREATE INDEX ${job}_destination ON ${job} (${destination})`,
      );
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const [job] of JOBS)
      await runner.query(`DROP INDEX ${job}_destination`);
  }
}
