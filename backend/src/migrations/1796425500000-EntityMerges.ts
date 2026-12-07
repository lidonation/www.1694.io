import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Spec 18 section 6.1 (#621): an entry merged into another. The slug that goes keeps its
 * `entity_slugs` row; every slug look-up follows `entity_merges` to the entry that stays.
 */
export class EntityMerges1796425500000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_merges (
        entity_id text PRIMARY KEY REFERENCES entities(id),
        into_entity_id text NOT NULL REFERENCES entities(id),
        record_id bigint NOT NULL UNIQUE REFERENCES entity_records(id),
        merged_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK(isfinite(merged_at)),
        CHECK(entity_id<>into_entity_id)
      );
      CREATE INDEX entity_merges_into ON entity_merges(into_entity_id);
      CREATE TRIGGER entity_merges_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_merges
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      CREATE FUNCTION entity_merge_guard() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM entity_merges WHERE entity_id=NEW.into_entity_id) THEN
          RAISE check_violation USING MESSAGE='An entry cannot be merged into one that was already merged';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_merge_guard BEFORE INSERT ON entity_merges
        FOR EACH ROW EXECUTE FUNCTION entity_merge_guard();
      -- Nothing is written against an entry once it is merged: a decision that read its id before
      -- the merge fails instead of adding a Record entry, a manager or a link to the entry that went.
      -- The key-share lock waits for a merge that holds the entry, so the check sees it once committed.
      CREATE FUNCTION entity_not_merged() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.entity_id IS NULL THEN RETURN NEW; END IF;
        PERFORM 1 FROM entities WHERE id=NEW.entity_id FOR KEY SHARE;
        IF EXISTS (SELECT 1 FROM entity_merges WHERE entity_id=NEW.entity_id) THEN
          RAISE check_violation USING MESSAGE='This entry was merged into another';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_records_not_merged BEFORE INSERT ON entity_records
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged();
      CREATE FUNCTION entity_merged_unclaimed() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (NEW.approved_claim_count>0 OR NEW.active_wallet_link_count>0)
          AND EXISTS (SELECT 1 FROM entity_merges WHERE entity_id=NEW.id) THEN
          RAISE check_violation USING MESSAGE='This entry was merged into another';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_merged_unclaimed BEFORE UPDATE OF approved_claim_count,active_wallet_link_count ON entities
        FOR EACH ROW EXECUTE FUNCTION entity_merged_unclaimed();
      -- The entry an id answers as now: itself, or the end of its chain of merges.
      CREATE FUNCTION entity_current(p_id text) RETURNS text LANGUAGE sql STABLE AS $$
        WITH RECURSIVE hop(id,depth) AS (
          SELECT p_id,0
          UNION ALL SELECT m.into_entity_id,h.depth+1 FROM hop h JOIN entity_merges m ON m.entity_id=h.id
        ) SELECT id FROM hop ORDER BY depth DESC LIMIT 1
      $$;
      -- The entry a current or earlier slug, or the slug of a merged entry, answers as; NULL when unknown.
      CREATE FUNCTION entity_by_slug(p_slug text) RETURNS text LANGUAGE sql STABLE AS $$
        SELECT entity_current(entity_id) FROM entity_slugs WHERE slug=p_slug
      $$;
      -- An entry and every entry merged into it, at any depth: whose Records are joined.
      CREATE FUNCTION entity_joined(p_id text) RETURNS SETOF text LANGUAGE sql STABLE AS $$
        WITH RECURSIVE joined(id) AS (
          SELECT p_id
          UNION SELECT m.entity_id FROM joined j JOIN entity_merges m ON m.into_entity_id=j.id
        ) SELECT id FROM joined
      $$;
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`DROP FUNCTION entity_joined(text); DROP FUNCTION entity_by_slug(text);
      DROP FUNCTION entity_current(text);
      DROP TRIGGER entity_merged_unclaimed ON entities; DROP FUNCTION entity_merged_unclaimed();
      DROP TRIGGER entity_records_not_merged ON entity_records; DROP FUNCTION entity_not_merged();
      DROP TABLE entity_merges; DROP FUNCTION entity_merge_guard();`);
  }
}
