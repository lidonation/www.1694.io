import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #893: "we looked and found nothing", so an entity with no public code differs from one nobody checked. */
export class EntityWorkNotFound1798583000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_work_not_found (
        entity_id text NOT NULL REFERENCES entities(id),
        work_type text NOT NULL CHECK(work_type IN ('code','leaderboard_app')),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        looked_in text NOT NULL CHECK(length(btrim(looked_in))>0),
        PRIMARY KEY(entity_id,work_type)
      );
      CREATE TRIGGER entity_work_not_found_not_merged BEFORE INSERT ON entity_work_not_found
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged();
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE entity_work_not_found');
  }
}
