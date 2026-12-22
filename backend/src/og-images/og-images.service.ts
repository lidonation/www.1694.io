import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Readable } from 'node:stream';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import {
  OG_DEFAULT_LOCALE,
  OG_IMAGE_TYPES,
  ogHashSchema,
  ogIdSchema,
  ogImageKey,
  ogTypeSchema,
  type OgImageRecord,
  type OgLocale,
} from './og-images.contract';

type Row = {
  object_type: string;
  object_id: string;
  content_hash: string;
  rendered_at: Date | string;
  size: number;
};

@Injectable()
export class OgImagesService {
  private readonly logger = new Logger(OgImagesService.name);
  private readonly types: ReadonlySet<string>;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly store: PrivateUploadStore,
    @Inject(OG_IMAGE_TYPES) types: readonly string[],
  ) {
    this.types = new Set(types);
  }

  served(type: string) {
    return this.types.has(type);
  }

  /** The object's image in one language, or null until that one is rendered. */
  async latest(
    type: string,
    id: string,
    locale: OgLocale = OG_DEFAULT_LOCALE,
  ): Promise<OgImageRecord | null> {
    const rows: Row[] =
      locale === OG_DEFAULT_LOCALE
        ? await this.db.query(
            `SELECT object_type, object_id, content_hash, rendered_at, size
              FROM og_images WHERE object_type = $1 AND object_id = $2`,
            [type, id],
          )
        : await this.db.query(
            `SELECT object_type, object_id, content_hash, rendered_at, size
              FROM og_image_translations
              WHERE object_type = $1 AND object_id = $2 AND locale = $3`,
            [type, id, locale],
          );
    const row = rows[0];
    if (!row) return null;
    return {
      type: row.object_type,
      id: row.object_id,
      hash: row.content_hash,
      locale,
      renderedAt: new Date(row.rendered_at).toISOString(),
      size: Number(row.size),
    };
  }

  /** Stream the stored PNG, or null when the object is gone from storage. */
  async open(record: OgImageRecord): Promise<Readable | null> {
    try {
      return await this.store.get(
        ogImageKey(record.type, record.id, record.hash),
      );
    } catch (error) {
      this.logger.warn(
        `OG image ${record.type}/${record.id}/${record.hash} unreadable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /**
   * Upload a rendered PNG under its content hash, then point the object at it.
   * The object is written first so a stored hash always has bytes behind it.
   */
  async save(type: string, id: string, hash: string, png: Buffer) {
    // Same shape the controller serves, so every stored key is reachable.
    ogTypeSchema.parse(type);
    ogIdSchema.parse(id);
    ogHashSchema.parse(hash);
    await this.store.put(ogImageKey(type, id, hash), png, 'image/png');
    await this.db.query(
      `INSERT INTO og_images (object_type, object_id, content_hash, size)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (object_type, object_id) DO UPDATE SET
          content_hash = EXCLUDED.content_hash,
          size = EXCLUDED.size,
          rendered_at = now()`,
      [type, id, hash, png.length],
    );
  }
}
