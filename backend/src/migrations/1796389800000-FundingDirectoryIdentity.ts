import type { MigrationInterface, QueryRunner } from 'typeorm';
import catalogue from '../funding-groups/data/catalogue-v2.json';

// Frozen input, like the initial registry migration. No evolving runtime validator.
export class FundingDirectoryIdentity1796389800000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query('SELECT pg_advisory_xact_lock(1694, 369)');
    const data = JSON.stringify(catalogue);
    await r.query(`CREATE TABLE funding_directory_identity_previous (
      slug text PRIMARY KEY, position integer NOT NULL, record jsonb NOT NULL
    )`);
    await r.query(
      `INSERT INTO funding_directory_identity_previous
      SELECT slug,position,record FROM funding_groups
      WHERE slug IN (SELECT g->>'slug' FROM jsonb_array_elements($1::jsonb->'groups') g)`,
      [data],
    );
    await r.query(`
      CREATE FUNCTION funding_directory_no_process() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM pg_advisory_xact_lock(1694,369);
        IF EXISTS (
          SELECT 1 FROM funding_groups g WHERE g.record->>'fundingModel'='not-applicable'
          AND (COALESCE(length(trim(g.record->>'fundingModelReason')),0)=0
            OR g.record->'mechanism' IS DISTINCT FROM 'null'::jsonb
            OR g.record->'reportedFigures' IS DISTINCT FROM '[]'::jsonb
            OR g.record->'filters' IS DISTINCT FROM '[]'::jsonb
            OR EXISTS (SELECT 1 FROM funding_cycles c WHERE c.group_slug=g.slug))
        ) THEN RAISE EXCEPTION 'No-process group cannot have cycles, figures, filters or a mechanism and requires a reason'; END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER funding_group_no_process AFTER INSERT OR UPDATE ON funding_groups
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION funding_directory_no_process();
      CREATE CONSTRAINT TRIGGER funding_cycle_no_process AFTER INSERT OR UPDATE ON funding_cycles
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION funding_directory_no_process();
    `);
    await r.query(
      `INSERT INTO funding_groups(slug,position,record)
      SELECT g->>'slug',(g->>'position')::int,g-'slug'-'position'
      FROM jsonb_array_elements($1::jsonb->'groups') g
      ON CONFLICT(slug) DO UPDATE SET position=EXCLUDED.position,record=EXCLUDED.record`,
      [data],
    );
  }
  async down(r: QueryRunner) {
    await r.query('SELECT pg_advisory_xact_lock(1694, 369)');
    await r.query(`
      DROP TRIGGER funding_cycle_no_process ON funding_cycles;
      DROP TRIGGER funding_group_no_process ON funding_groups;
      DROP FUNCTION funding_directory_no_process();
    `);
    await r.query(
      `DELETE FROM funding_groups WHERE slug IN (
      SELECT g->>'slug' FROM jsonb_array_elements($1::jsonb->'groups') g
    ) AND slug NOT IN (SELECT slug FROM funding_directory_identity_previous)`,
      [JSON.stringify(catalogue)],
    );
    await r.query(`UPDATE funding_groups g SET position=p.position,record=p.record
      FROM funding_directory_identity_previous p WHERE p.slug=g.slug`);
    await r.query('DROP TABLE funding_directory_identity_previous');
  }
}
