import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A figure an entity supplies about itself; rows are only ever added and the latest wins. */
export class EntitySuppliedFigures1796410000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_figures (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        entity_id text NOT NULL REFERENCES entities(id),
        figure text NOT NULL CHECK(figure IN ('awarded','distributed','returned')),
        amount_lovelace numeric(20,0) NOT NULL CHECK(amount_lovelace>=0),
        recorded_on date NOT NULL CHECK(isfinite(recorded_on)),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0)
      );
      CREATE INDEX entity_figure_latest ON entity_figures(entity_id,figure,recorded_on DESC,id DESC);
      CREATE TRIGGER entity_figures_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_figures
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
    `);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE entity_figures`);
  }
}
