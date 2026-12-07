import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Survey pins and definitions name actions read from the Cardano gateway, so
 * they no longer reference the synced `proposals` table.
 */
export class SurveyActionsOffChainTables1796425700000 implements MigrationInterface {
  name = 'SurveyActionsOffChainTables1796425700000';

  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE voting_center_survey_pin
        DROP CONSTRAINT IF EXISTS voting_center_survey_pin_proposal_id_fkey;
      ALTER TABLE voting_center_survey_definition
        DROP CONSTRAINT IF EXISTS voting_center_survey_definition_proposal_id_fkey;
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      ALTER TABLE voting_center_survey_pin
        ADD CONSTRAINT voting_center_survey_pin_proposal_id_fkey
        FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE CASCADE NOT VALID;
      ALTER TABLE voting_center_survey_definition
        ADD CONSTRAINT voting_center_survey_definition_proposal_id_fkey
        FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE CASCADE NOT VALID;
    `);
  }
}
