import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The sitemap files the queue builds and the website serves. */
export class SitemapFiles1797100000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE sitemap_files (
      name text PRIMARY KEY CHECK (name ~ '^[a-z-]+-[0-9]+$'),
      paths jsonb NOT NULL,
      built_at timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE sitemap_files');
  }
}
