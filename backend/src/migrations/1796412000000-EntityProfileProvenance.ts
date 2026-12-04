import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityProfileProvenance1796412000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`SET CONSTRAINTS entity_canonical_slug IMMEDIATE;
      ALTER TABLE entities
      ADD COLUMN kind_source text NOT NULL DEFAULT 'public_record' CHECK(kind_source IN ('public_record','entity')),
      ADD COLUMN kind_recorded_on timestamptz NOT NULL DEFAULT now() CHECK(isfinite(kind_recorded_on)),
      ADD COLUMN status_recorded_on timestamptz NOT NULL DEFAULT now() CHECK(isfinite(status_recorded_on));
      UPDATE entities e SET kind_recorded_on=COALESCE((SELECT recorded_on::timestamptz FROM entity_details WHERE entity_id=e.id AND field='name'),r.first_entry),status_recorded_on=r.first_entry
        FROM (SELECT entity_id,min(recorded_at) AS first_entry FROM entity_records GROUP BY entity_id) r WHERE r.entity_id=e.id;
      CREATE FUNCTION entity_profile_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.kind IS DISTINCT FROM OLD.kind OR NEW.kind_source IS DISTINCT FROM OLD.kind_source THEN NEW.kind_recorded_on=clock_timestamp(); END IF;
        IF (CASE WHEN NEW.approved_claim_count=0 THEN 'unclaimed' WHEN NEW.active_wallet_link_count>0 THEN 'claimed_wallet_linked' ELSE 'claimed' END) IS DISTINCT FROM OLD.status
          THEN NEW.status_recorded_on=clock_timestamp(); END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_profile_provenance BEFORE UPDATE ON entities FOR EACH ROW EXECUTE FUNCTION entity_profile_provenance();
      SET CONSTRAINTS entity_canonical_slug DEFERRED;`);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TRIGGER entity_profile_provenance ON entities; DROP FUNCTION entity_profile_provenance();
      ALTER TABLE entities DROP COLUMN kind_source,DROP COLUMN kind_recorded_on,DROP COLUMN status_recorded_on;`);
  }
}
