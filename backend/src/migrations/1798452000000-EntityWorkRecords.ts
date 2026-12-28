import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = [
  'entity_work_items',
  'entity_work_left_out',
  'entity_work_links',
];

/** #886: the code and apps that belong to an entity, and the awards that paid for them. */
export class EntityWorkRecords1798452000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_work_items (
        entity_id text NOT NULL REFERENCES entities(id),
        kind text NOT NULL,
        ref text NOT NULL,
        shared boolean NOT NULL DEFAULT false,
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        PRIMARY KEY(entity_id,kind,ref),
        CHECK(CASE kind
          WHEN 'github_organisation' THEN ref ~ '^[a-z0-9][a-z0-9-]{0,38}$'
          WHEN 'github_repository' THEN ref ~ '^[a-z0-9][a-z0-9-]{0,38}/(?!\\.{1,2}$)[a-z0-9._-]{1,100}$'
          WHEN 'leaderboard_app' THEN ref ~ '^[a-z0-9$][^[:space:]A-Z]{0,99}$'
          ELSE false END)
      );
      CREATE INDEX entity_work_item_lookup ON entity_work_items(kind,ref);
      CREATE TABLE entity_work_left_out (
        entity_id text NOT NULL,
        kind text NOT NULL DEFAULT 'github_organisation' CHECK(kind='github_organisation'),
        ref text NOT NULL,
        repository text NOT NULL CHECK(repository ~ '^(?!\\.{1,2}$)[a-z0-9._-]{1,100}$'),
        reason text NOT NULL CHECK(length(btrim(reason))>0),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        PRIMARY KEY(entity_id,ref,repository),
        FOREIGN KEY(entity_id,kind,ref) REFERENCES entity_work_items ON UPDATE CASCADE ON DELETE CASCADE
      );
      CREATE TABLE entity_work_links (
        entity_id text NOT NULL,
        kind text NOT NULL,
        ref text NOT NULL,
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        award_source text NOT NULL CHECK(length(btrim(award_source))>0),
        award_id text NOT NULL CHECK(length(btrim(award_id))>0),
        status text NOT NULL CHECK(status IN ('suggested','confirmed')),
        reviewer text CHECK(length(btrim(reviewer))>0),
        reviewed_on date CHECK(isfinite(reviewed_on)),
        basis text NOT NULL CHECK(basis IN ('action_metadata','public_record','lido_nation')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        PRIMARY KEY(entity_id,kind,ref,network,award_source,award_id),
        FOREIGN KEY(entity_id,kind,ref) REFERENCES entity_work_items ON UPDATE CASCADE ON DELETE CASCADE,
        CONSTRAINT entity_work_link_reviewed CHECK((status='confirmed')=(reviewer IS NOT NULL)
          AND (status='confirmed')=(reviewed_on IS NOT NULL))
      );
      CREATE INDEX entity_work_link_award ON entity_work_links(network,award_source,award_id);
    `);
    for (const table of TABLES)
      await r.query(`CREATE TRIGGER ${table}_not_merged BEFORE INSERT ON ${table}
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged()`);
  }

  async down(r: QueryRunner) {
    await r.query(`DROP TABLE ${[...TABLES].reverse().join(',')}`);
  }
}
