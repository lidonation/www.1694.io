import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Constitution texts read from ipfs:// were requested outside the gateway's
 * /ipfs path, so every one was stored as unreachable and backed off for up to
 * six hours. Clear that backoff so the corrected fetch runs on the next minute.
 */
export class RetryUnreachableConstitutionTexts1797000700000 implements MigrationInterface {
  name = 'RetryUnreachableConstitutionTexts1797000700000';

  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE constitution_retry_1797000700000 AS
        SELECT anchor_hash, attempts, next_attempt_at, now() AS reset_at
        FROM constitution_texts
        WHERE text_check = 'unreachable' AND anchor_url ILIKE 'ipfs://%'
        FOR UPDATE;

      UPDATE constitution_texts t SET attempts = 0, next_attempt_at = s.reset_at
      FROM constitution_retry_1797000700000 s WHERE t.anchor_hash = s.anchor_hash;
    `);
  }

  async down(queryRunner: QueryRunner) {
    // A worker lease changes the timestamp even before the attempt finishes.
    await queryRunner.query(`
      UPDATE constitution_texts t SET attempts = s.attempts, next_attempt_at = s.next_attempt_at
      FROM constitution_retry_1797000700000 s
      WHERE t.anchor_hash = s.anchor_hash AND t.text_check = 'unreachable'
        AND t.attempts = 0 AND t.next_attempt_at = s.reset_at;
      DROP TABLE constitution_retry_1797000700000;
    `);
  }
}
