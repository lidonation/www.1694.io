import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ConstitutionComparisons1796425100000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE constitution_comparisons (
        from_hash text REFERENCES constitution_texts(anchor_hash),
        to_hash text REFERENCES constitution_texts(anchor_hash),
        comparer_version smallint NOT NULL,
        result jsonb NOT NULL,
        PRIMARY KEY (from_hash, to_hash, comparer_version)
      )
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE constitution_comparisons');
  }
}
