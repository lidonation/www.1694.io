import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #915: `entity_id` is the investor, subcontractor, parent or member of `of_entity_id`. */
export class EntityRelationships1798711200000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_relationships (
        entity_id text NOT NULL REFERENCES entities(id),
        kind text NOT NULL CHECK(kind IN ('investor','subcontractor','parent','member')),
        of_entity_id text NOT NULL REFERENCES entities(id),
        started_on date CHECK(isfinite(started_on)),
        ended_on date CHECK(isfinite(ended_on)),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(evidence ~ 'https?://[^[:space:]]'),
        PRIMARY KEY(entity_id,kind,of_entity_id),
        CHECK(entity_id<>of_entity_id),
        CHECK(ended_on>=started_on)
      );
      -- One record for two entities and a kind, whichever way round it is written.
      CREATE UNIQUE INDEX entity_relationship_pair
        ON entity_relationships(kind,LEAST(entity_id,of_entity_id),GREATEST(entity_id,of_entity_id));
      CREATE INDEX entity_relationship_of ON entity_relationships(of_entity_id);
      -- As entity_not_merged(), for both entries.
      CREATE FUNCTION entity_relationship_not_merged() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM 1 FROM entities WHERE id IN (NEW.entity_id,NEW.of_entity_id) ORDER BY id FOR KEY SHARE;
        IF EXISTS (SELECT 1 FROM entity_merges WHERE entity_id IN (NEW.entity_id,NEW.of_entity_id)) THEN
          RAISE check_violation USING MESSAGE='This entry was merged into another';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_relationships_not_merged BEFORE INSERT ON entity_relationships
        FOR EACH ROW EXECUTE FUNCTION entity_relationship_not_merged();
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`DROP TABLE entity_relationships;
      DROP FUNCTION entity_relationship_not_merged();`);
  }
}
