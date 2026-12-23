import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Until when a rate-limited chat channel sends nothing, read by every queue pod (#810). */
export class ChatChannelPause1797300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE notification_chat_pause (
        channel text PRIMARY KEY,
        paused_until timestamptz NOT NULL
      );
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE notification_chat_pause;');
  }
}
