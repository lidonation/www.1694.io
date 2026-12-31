import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #915: people are kept apart from `entities`, whose rows can never be deleted. No name belongs in
 * this public repository, so people are imported from a private file and never by a migration.
 */
export class EntityPeople1798711300000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE people (
        -- Outlives the record in removed_people, so it is random and says nothing about the person.
        id text PRIMARY KEY CHECK(id ~ '^per_[a-f0-9]{16}$'),
        slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        name text NOT NULL CHECK(length(btrim(name))>0),
        -- Set when a funded entity is this person.
        entity_id text REFERENCES entities(id)
      );
      CREATE INDEX people_entity ON people(entity_id);
      CREATE TABLE person_links (
        person_id text NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        url text NOT NULL CHECK(url ~ '^https?://[^[:space:]]+$'),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(evidence ~ 'https?://[^[:space:]]'),
        PRIMARY KEY(person_id,url)
      );
      CREATE TABLE person_roles (
        person_id text NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        entity_id text NOT NULL REFERENCES entities(id),
        kind text NOT NULL CHECK(kind IN ('founder','executive_lead','board_member','proposal_lead')),
        started_on date CHECK(isfinite(started_on)),
        ended_on date CHECK(isfinite(ended_on)),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(evidence ~ 'https?://[^[:space:]]'),
        PRIMARY KEY(person_id,entity_id,kind),
        CHECK(ended_on>=started_on)
      );
      CREATE INDEX person_role_entity ON person_roles(entity_id);
      CREATE TABLE removed_people (
        person_id text PRIMARY KEY CHECK(person_id ~ '^per_[a-f0-9]{16}$'),
        removed_on date NOT NULL DEFAULT CURRENT_DATE
      );
      CREATE TRIGGER removed_people_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON removed_people
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      CREATE TRIGGER people_not_merged BEFORE INSERT OR UPDATE OF entity_id ON people
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged();
      CREATE TRIGGER person_roles_not_merged BEFORE INSERT ON person_roles
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged();
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE removed_people,person_roles,person_links,people');
  }
}
