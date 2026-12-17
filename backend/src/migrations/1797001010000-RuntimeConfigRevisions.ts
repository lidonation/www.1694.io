import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Last-known-good runtime settings (#727). Revisions are copied from the
 * private CMS after validation and never changed; any backend replica can
 * boot from them while the CMS is unavailable. `runtime_config_source`
 * records when a replica last confirmed the current revision with the CMS,
 * so every replica reports the same freshness.
 */
export class RuntimeConfigRevisions1797001010000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE runtime_config_revision (
        environment text NOT NULL CHECK (environment IN ('preview', 'mainnet')),
        revision integer NOT NULL CHECK (revision > 0),
        based_on integer NOT NULL CHECK (based_on >= 0 AND based_on < revision),
        published_at timestamptz NOT NULL,
        reason text NOT NULL CHECK (btrim(reason) <> '' AND length(reason) <= 2000),
        "values" jsonb NOT NULL CHECK (jsonb_typeof("values") = 'object'),
        content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
        received_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (environment, revision)
      );
      CREATE FUNCTION runtime_config_revision_append_only() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'runtime_config_revision is append-only';
        END;
      $$;
      CREATE TRIGGER runtime_config_revision_append_only
        BEFORE UPDATE OR DELETE ON runtime_config_revision
        FOR EACH ROW EXECUTE FUNCTION runtime_config_revision_append_only();
      CREATE TRIGGER runtime_config_revision_no_truncate
        BEFORE TRUNCATE ON runtime_config_revision
        FOR EACH STATEMENT EXECUTE FUNCTION runtime_config_revision_append_only();
      CREATE TABLE runtime_config_source (
        environment text PRIMARY KEY CHECK (environment IN ('preview', 'mainnet')),
        confirmed_revision integer CHECK (confirmed_revision > 0),
        confirmed_at timestamptz,
        last_error text CHECK (last_error IN ('unreachable', 'rejected', 'invalid', 'conflict', 'regressed')),
        last_error_at timestamptz
      );
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE runtime_config_source;
      DROP TABLE runtime_config_revision;
      DROP FUNCTION runtime_config_revision_append_only();
    `);
  }
}
