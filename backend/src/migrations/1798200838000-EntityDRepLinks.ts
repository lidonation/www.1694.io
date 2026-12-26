import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #838: every DRep link says who recorded it, when and on what evidence, and a DRep belongs to one entity. */
export class EntityDRepLinks1798200838000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_dreps
        ADD basis text NOT NULL DEFAULT 'public_record' CHECK(basis IN ('public_record','lido_nation')),
        ADD recorded_on date NOT NULL DEFAULT '2026-12-21' CHECK(isfinite(recorded_on)),
        ADD evidence text NOT NULL DEFAULT 'Listed in the public-record catalogue, before links kept their own evidence.'
          CHECK(length(btrim(evidence))>0);
      ALTER TABLE entity_dreps
        ALTER basis DROP DEFAULT, ALTER recorded_on DROP DEFAULT, ALTER evidence DROP DEFAULT;
      DROP INDEX entity_drep_lookup;
      CREATE UNIQUE INDEX entity_drep_one_entity ON entity_dreps(network,drep_id);
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      DROP INDEX entity_drep_one_entity;
      CREATE INDEX entity_drep_lookup ON entity_dreps(network,drep_id);
      ALTER TABLE entity_dreps DROP basis, DROP recorded_on, DROP evidence;
    `);
  }
}
