import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TimelineFiguresRevision1796013000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE timeline_figures_revision (
      id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 0,
      generation text NOT NULL DEFAULT md5(random()::text || clock_timestamp()::text),
      updated_at timestamptz
    ); INSERT INTO timeline_figures_revision(id) VALUES(1)`);
    await runner.query(`CREATE FUNCTION bump_timeline_figures_revision() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE timeline_figures_revision SET revision=revision+1,updated_at=clock_timestamp() WHERE id=1;
        RETURN NULL;
      END $$`);
    for (const table of [
      'proposal_votes',
      'drep_timeline_event',
      'dreps',
      'sync_state',
    ]) {
      await runner.query(`CREATE TRIGGER timeline_figures_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${table}
        FOR EACH STATEMENT EXECUTE FUNCTION bump_timeline_figures_revision()`);
    }
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const table of [
      'proposal_votes',
      'drep_timeline_event',
      'dreps',
      'sync_state',
    ]) {
      await runner.query(`DROP TRIGGER timeline_figures_changed ON ${table}`);
    }
    await runner.query('DROP FUNCTION bump_timeline_figures_revision()');
    await runner.query('DROP TABLE timeline_figures_revision');
  }
}
