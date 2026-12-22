import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { expect, test } from 'vitest';
import type { PrivateUploadStore } from '../attachment/private-upload.store';
import { OgImages1797001109000 } from '../migrations/1797001109000-OgImages';
import { OgImageTranslations1797001114000 } from '../migrations/1797001114000-OgImageTranslations';
import { OgImagesService } from './og-images.service';

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;

test.skipIf(!url)(
  'save uploads before upserting the latest hash; latest reads it back',
  async () => {
    const schema = `test_og_images_${randomUUID().replaceAll('-', '')}`;
    const db = new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    });
    await db.initialize();
    const runner = db.createQueryRunner();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await new OgImages1797001109000().up(runner);
      const translations = new OgImageTranslations1797001114000();
      await translations.up(runner);
      const puts: string[] = [];
      const store = {
        put: (key: string) => {
          puts.push(key);
          return Promise.resolve();
        },
      } as unknown as PrivateUploadStore;
      const service = new OgImagesService(db, store, ['drep']);
      await service.save('drep', 'drep1x', 'a'.repeat(64), Buffer.alloc(10));
      await service.save('drep', 'drep1x', 'b'.repeat(64), Buffer.alloc(20));
      expect(puts).toEqual([
        `og/drep/drep1x/${'a'.repeat(64)}.png`,
        `og/drep/drep1x/${'b'.repeat(64)}.png`,
      ]);
      expect(await service.latest('drep', 'drep1x')).toMatchObject({
        hash: 'b'.repeat(64),
        size: 20,
      });
      expect(await service.latest('drep', 'missing')).toBeNull();
      const translation = (locale: string) =>
        runner.query(
          `INSERT INTO og_image_translations
            (object_type, object_id, locale, content_hash, size)
            VALUES ('drep', 'drep1x', $1, $2, 30)`,
          [locale, 'c'.repeat(64)],
        );
      await translation('ja');
      await expect(translation('ja')).rejects.toThrow(/duplicate key/);
      expect(await service.latest('drep', 'drep1x', 'ja')).toMatchObject({
        hash: 'c'.repeat(64),
        locale: 'ja',
        size: 30,
      });
      expect(await service.latest('drep', 'drep1x', 'de')).toBeNull();
      expect(await service.latest('drep', 'drep1x')).toMatchObject({
        hash: 'b'.repeat(64),
        locale: 'en',
      });
      // A removed image takes its translations with it.
      await runner.query(`DELETE FROM og_images WHERE object_id = 'drep1x'`);
      expect(await service.latest('drep', 'drep1x', 'ja')).toBeNull();
      await translations.down(runner);
      await new OgImages1797001109000().down(runner);
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
