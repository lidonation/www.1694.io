import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoleSurveyDefinitions1796426300000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE voting_center_survey_definition
      ADD COLUMN role_extension boolean NOT NULL DEFAULT false`);
  }

  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE voting_center_survey_definition
      DROP COLUMN role_extension`);
  }
}
