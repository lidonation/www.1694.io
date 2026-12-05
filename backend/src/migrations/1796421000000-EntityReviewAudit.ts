import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityReviewAudit1796421000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE entity_review_audit (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      entity_id text NOT NULL REFERENCES entities(id),
      network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
      reviewer_stake_address text NOT NULL CHECK(length(btrim(reviewer_stake_address))>0),
      decision text NOT NULL CHECK(length(btrim(decision))>0),
      reason text NOT NULL CHECK(length(btrim(reason))>0),
      details jsonb NOT NULL CHECK(jsonb_typeof(details)='object'),
      record_id bigint NOT NULL UNIQUE REFERENCES entity_records(id),
      decided_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK(isfinite(decided_at))
    );
    CREATE INDEX entity_review_audit_lookup ON entity_review_audit(entity_id,network,decided_at,id);
    CREATE TRIGGER entity_review_audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_review_audit
      FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE entity_review_audit');
  }
}
