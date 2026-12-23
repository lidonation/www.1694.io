import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The last good copy of the public project data, built by the queue. */
export class ProjectActivity1797200000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE project_activity (
      id boolean PRIMARY KEY DEFAULT true CHECK (id),
      page jsonb NOT NULL,
      summary jsonb NOT NULL,
      work jsonb NOT NULL,
      refreshed_at timestamptz NOT NULL
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE project_activity');
  }
}
