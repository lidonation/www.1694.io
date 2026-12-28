import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Every listed commit by day, and the commit the last refresh read up to. */
export class ProjectActivityCommits1798420000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE project_activity ADD COLUMN commits jsonb');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE project_activity DROP COLUMN commits');
  }
}
