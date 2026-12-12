import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityRecordTemplates1796424200000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE entity_records ADD COLUMN params jsonb
      CHECK (jsonb_typeof(params) = 'object');
      ALTER TABLE entity_review_audit ALTER COLUMN record_id DROP NOT NULL;`);
  }

  async down(r: QueryRunner) {
    // Do not discard immutable public snapshots or invent public rows for private decisions.
    const [row] = await r.manager.query<{ used: boolean }[]>(`SELECT
      EXISTS (SELECT 1 FROM entity_records WHERE params IS NOT NULL)
      OR EXISTS (SELECT 1 FROM entity_review_audit WHERE record_id IS NULL) AS used`);
    if (row.used)
      throw new Error(
        'Entity Record templates are in use; roll forward to preserve history',
      );
    await r.query(`ALTER TABLE entity_review_audit ALTER COLUMN record_id SET NOT NULL;
      ALTER TABLE entity_records DROP COLUMN params;`);
  }
}
