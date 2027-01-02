import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #942: what reviewers confirmed about treasury projects, without who they are or what
 * they wrote, so that the public API's role can read it.
 */
export class TreasuryReviewedViews1798860000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE VIEW treasury_reviewed_matches AS
        SELECT network,action_ref,tracking,instance_id,project_id,
          CASE WHEN vendor_reviewer IS NOT NULL THEN vendor_entity_id END AS vendor_entity_id
        FROM treasury_action_matches WHERE reviewer IS NOT NULL;
      CREATE VIEW treasury_confirmed_kinds AS
        SELECT DISTINCT ON (network,subject,instance_id,ref) network,subject,instance_id,ref,kind
        FROM treasury_kinds_of_work WHERE reviewer IS NOT NULL
        ORDER BY network,subject,instance_id,ref,id DESC;
    `);
  }

  async down(r: QueryRunner) {
    await r.query(
      'DROP VIEW treasury_confirmed_kinds,treasury_reviewed_matches',
    );
  }
}
