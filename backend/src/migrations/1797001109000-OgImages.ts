import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Latest rendered Open Graph image per public object (#792). */
export class OgImages1797001109000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE og_images (
      object_type text NOT NULL,
      object_id text NOT NULL,
      content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{16,64}$'),
      rendered_at timestamptz NOT NULL DEFAULT now(),
      size integer NOT NULL CHECK (size > 0),
      PRIMARY KEY (object_type, object_id)
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE og_images');
  }
}
