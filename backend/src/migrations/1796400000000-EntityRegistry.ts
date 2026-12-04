import type { MigrationInterface, QueryRunner } from 'typeorm';
import catalogue from '../entity-registry/data/public-record-2026-11-19.json';

// Frozen input and SQL: later editorial helpers must not change this historical load.
export class EntityRegistry1796400000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entities (
        id text PRIMARY KEY CHECK(id ~ '^ent_[a-z0-9]+([_-][a-z0-9]+)*$'),
        slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        kind text NOT NULL CHECK(kind IN ('organisation','company','open_source_project','dao','member_based_organisation','community_group','person')),
        approved_claim_count integer NOT NULL DEFAULT 0 CHECK(approved_claim_count>=0),
        active_wallet_link_count integer NOT NULL DEFAULT 0 CHECK(active_wallet_link_count>=0),
        status text GENERATED ALWAYS AS (CASE WHEN approved_claim_count=0 THEN 'unclaimed'
          WHEN active_wallet_link_count>0 THEN 'claimed_wallet_linked' ELSE 'claimed' END) STORED
      );
      CREATE TABLE entity_slugs (
        slug text PRIMARY KEY CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        entity_id text NOT NULL REFERENCES entities(id), UNIQUE(entity_id,slug)
      );
      ALTER TABLE entities ADD CONSTRAINT entity_canonical_slug
        FOREIGN KEY(id,slug) REFERENCES entity_slugs(entity_id,slug) DEFERRABLE INITIALLY DEFERRED;
      CREATE INDEX entity_slug_target ON entity_slugs(entity_id);
      CREATE FUNCTION entity_identity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.id IS DISTINCT FROM OLD.id OR NEW.slug IS DISTINCT FROM OLD.slug THEN
          RAISE EXCEPTION 'Entity id and canonical slug are immutable';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER entity_identity_immutable BEFORE UPDATE ON entities
        FOR EACH ROW EXECUTE FUNCTION entity_identity_immutable();
      CREATE FUNCTION entity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Entity record/slug is append-only'; END $$;
      CREATE TRIGGER entity_slugs_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_slugs
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      CREATE TABLE entity_details (
        entity_id text NOT NULL REFERENCES entities(id),
        field text NOT NULL CHECK(field IN ('name','description','logo','website','x','github','cardano_forum')),
        value jsonb NOT NULL CHECK(value <> 'null'::jsonb),
        source text NOT NULL CHECK(source IN ('public_record','entity')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        PRIMARY KEY(entity_id,field),
        CHECK ((field='logo' AND jsonb_typeof(value)='object') OR
          (field<>'logo' AND jsonb_typeof(value)='string' AND length(btrim(value#>>'{}'))>0))
      );
      CREATE TABLE entity_governance_actions (
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        PRIMARY KEY(entity_id,network,action_ref)
      );
      CREATE INDEX entity_action_lookup ON entity_governance_actions(network,action_ref);
      CREATE TABLE entity_proposals (
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        proposal_source text NOT NULL CHECK(length(btrim(proposal_source))>0),
        proposal_id text NOT NULL CHECK(length(btrim(proposal_id))>0),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        PRIMARY KEY(entity_id,network,proposal_source,proposal_id)
      );
      CREATE INDEX entity_proposal_lookup ON entity_proposals(network,proposal_source,proposal_id);
      CREATE TABLE entity_groups (
        entity_id text NOT NULL REFERENCES entities(id),
        group_slug text NOT NULL REFERENCES funding_groups(slug), PRIMARY KEY(entity_id,group_slug)
      );
      CREATE INDEX entity_group_lookup ON entity_groups(group_slug);
      CREATE TABLE entity_dreps (
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        drep_id text NOT NULL CHECK(length(btrim(drep_id))>0), PRIMARY KEY(entity_id,network,drep_id)
      );
      CREATE INDEX entity_drep_lookup ON entity_dreps(network,drep_id);
      CREATE TABLE entity_records (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        entity_id text NOT NULL REFERENCES entities(id),
        recorded_at timestamptz NOT NULL DEFAULT now() CHECK(isfinite(recorded_at)),
        change text NOT NULL CHECK(length(btrim(change))>0),
        author text NOT NULL CHECK(author IN ('The entity','Lido Nation','Public record'))
      );
      CREATE INDEX entity_record_lookup ON entity_records(entity_id,recorded_at,id);
      CREATE TRIGGER entity_records_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_records
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      CREATE TABLE entity_imports (
        version text PRIMARY KEY, checksum text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    const data = JSON.stringify(catalogue);
    await r.query(
      `INSERT INTO entities(id,slug,kind)
      SELECT e->>'id',e->>'slug',e->>'kind' FROM jsonb_array_elements($1::jsonb->'entities') e`,
      [data],
    );
    await r.query(
      `INSERT INTO entity_slugs(slug,entity_id) SELECT slug,id FROM entities`,
    );
    await r.query(
      `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
      SELECT e->>'id',d->>'field',d->'value',d->>'source',(d->>'recordedOn')::date,d->>'evidence'
      FROM jsonb_array_elements($1::jsonb->'entities') e, jsonb_array_elements(e->'details') d`,
      [data],
    );
    await r.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      SELECT e->>'id',a->>'network',a->>'actionRef',a->>'basis',(a->>'recordedOn')::date,a->>'evidence'
      FROM jsonb_array_elements($1::jsonb->'entities') e, jsonb_array_elements(e->'actions') a`,
      [data],
    );
    await r.query(
      `INSERT INTO entity_groups(entity_id,group_slug)
      SELECT e->>'id',g FROM jsonb_array_elements($1::jsonb->'entities') e, jsonb_array_elements_text(e->'groups') g`,
      [data],
    );
    await r.query(`INSERT INTO entity_records(entity_id,change,author)
      SELECT id,'Built from the public record','Public record' FROM entities`);
    await r.query(
      `INSERT INTO entity_imports(version,checksum) VALUES($1,$2)`,
      [
        catalogue.version,
        'f607e29db136d3dffd48dfdcbced31fa7ef6f72b4031ec62a09b7f43f4f2da0b',
      ],
    );
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE entity_imports, entity_records, entity_dreps, entity_groups,
      entity_proposals, entity_governance_actions, entity_details, entities, entity_slugs;
      DROP FUNCTION entity_identity_immutable(); DROP FUNCTION entity_append_only();`);
  }
}
