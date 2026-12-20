import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Unsubmitted survey answers, kept per governance identity like the Voting Center ballot. */
export class SurveyAnswerProgress1797001106000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE survey_answer_progress (
      role text NOT NULL,
      credential text NOT NULL,
      survey_tx text NOT NULL,
      survey_index integer NOT NULL,
      progress jsonb NOT NULL CHECK (pg_column_size(progress) <= 262144),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (role, credential, survey_tx, survey_index)
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE survey_answer_progress');
  }
}
