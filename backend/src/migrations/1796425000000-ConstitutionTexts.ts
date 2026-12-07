import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Spec 13 section 11: each constitution text, fetched once from its anchor and
 * checked against the anchor hash. A null check has not been fetched yet; a
 * match is final; anything else is retried at next_attempt_at.
 */
export class ConstitutionTexts1796425000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE constitution_texts (
        anchor_hash text PRIMARY KEY CHECK (anchor_hash ~ '^[0-9a-f]{64}$'),
        anchor_url text NOT NULL CHECK (octet_length(anchor_url) BETWEEN 1 AND 128),
        text_check text CHECK (text_check IN ('match','mismatch','unreachable')),
        body bytea,
        source_host text,
        fetched_at timestamptz,
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        next_attempt_at timestamptz DEFAULT now(),
        CONSTRAINT constitution_texts_kept_body CHECK (
          (text_check IS NOT NULL AND text_check IN ('match','mismatch'))
            = (body IS NOT NULL AND source_host IS NOT NULL AND fetched_at IS NOT NULL)),
        CONSTRAINT constitution_texts_match_final CHECK (
          text_check IS DISTINCT FROM 'match' OR next_attempt_at IS NULL)
      );
      CREATE INDEX constitution_texts_due ON constitution_texts(next_attempt_at)
        WHERE next_attempt_at IS NOT NULL;
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE constitution_texts');
  }
}
