import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Latest Open Graph image per public object and translated language; the
 * default language stays in `og_images`. Removing an object's image there
 * removes its translations.
 */
export class OgImageTranslations1797001114000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE og_image_translations (
      object_type text NOT NULL,
      object_id text NOT NULL,
      locale text NOT NULL CHECK (locale ~ '^[a-z]{2}$'),
      content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{16,64}$'),
      rendered_at timestamptz NOT NULL DEFAULT now(),
      size integer NOT NULL CHECK (size > 0),
      PRIMARY KEY (object_type, object_id, locale),
      FOREIGN KEY (object_type, object_id)
        REFERENCES og_images (object_type, object_id) ON DELETE CASCADE
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE og_image_translations');
  }
}
