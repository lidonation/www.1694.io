import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { DataSource } from 'typeorm';
import {
  OG_DEFAULT_LOCALE,
  OG_KEY_PREFIX,
  ogImageKey,
  type OgLocale,
} from './queue';

/** Postgres advisory lock: shared by every save, exclusive for a cleanup delete. */
const OG_STORE_LOCK = 1694802;
/** Leaves time for links and caches that still name a replaced image. */
export const OG_CLEANUP_MIN_AGE_MS = 24 * 60 * 60_000;
/** A larger backlog is finished by the following daily runs. */
export const OG_CLEANUP_MAX_DELETES = 20_000;
const IMAGE_KEY = new RegExp(
  `^${OG_KEY_PREFIX}/[^/]+/[^/]+/([0-9a-f]{32})\\.png$`,
);

export type OgCleanupReport = {
  deletes: boolean;
  scanned: number;
  unused: number;
  unusedBytes: number;
  deleted: number;
};

/**
 * Writes rendered images where the backend /og endpoint (#792) reads them:
 * the RustFS bucket under `og/…` and the `og_images` row per object.
 */
@Injectable()
export class OgImageStore implements OnModuleDestroy {
  private client?: S3Client;

  constructor(
    private readonly config: ConfigService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  private bucket() {
    const endpoint = this.config.get<string>('RUSTFS_ENDPOINT');
    const bucket = this.config.get<string>('RUSTFS_BUCKET');
    const accessKeyId = this.config.get<string>('RUSTFS_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('RUSTFS_SECRET_ACCESS_KEY');
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey)
      throw new Error('OG image storage is not configured (RUSTFS_*)');
    this.client ??= new S3Client({
      endpoint,
      region: this.config.get<string>('RUSTFS_REGION') || 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
      maxAttempts: 2,
      requestHandler: { connectionTimeout: 5000, requestTimeout: 30000 },
    });
    return { client: this.client, bucket };
  }

  async latestHash(
    type: string,
    id: string,
    locale: OgLocale = OG_DEFAULT_LOCALE,
  ): Promise<string | null> {
    const rows: { content_hash: string }[] =
      locale === OG_DEFAULT_LOCALE
        ? await this.db.query(
            'SELECT content_hash FROM og_images WHERE object_type = $1 AND object_id = $2',
            [type, id],
          )
        : await this.db.query(
            `SELECT content_hash FROM og_image_translations
              WHERE object_type = $1 AND object_id = $2 AND locale = $3`,
            [type, id, locale],
          );
    return rows[0]?.content_hash ?? null;
  }

  /** Every object of `type` with a stored image. */
  async ids(type: string): Promise<string[]> {
    const rows: { object_id: string }[] = await this.db.query(
      'SELECT object_id FROM og_images WHERE object_type = $1 ORDER BY object_id',
      [type],
    );
    return rows.map((row) => row.object_id);
  }

  /**
   * Bytes first, then the pointer, so a stored hash always has an image. The
   * shared lock keeps `cleanup` out in between: figures that return to earlier
   * values reuse a file the cleanup would otherwise see as unused.
   */
  async save(
    type: string,
    id: string,
    hash: string,
    png: Buffer,
    locale: OgLocale = OG_DEFAULT_LOCALE,
  ) {
    const { client, bucket } = this.bucket();
    await this.db.transaction(async (db) => {
      await db.query('SELECT pg_advisory_xact_lock_shared($1)', [
        OG_STORE_LOCK,
      ]);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: ogImageKey(type, id, hash),
          Body: png,
          ContentLength: png.length,
          ContentType: 'image/png',
        }),
      );
      if (locale !== OG_DEFAULT_LOCALE) {
        await db.query(
          `INSERT INTO og_image_translations
              (object_type, object_id, locale, content_hash, size)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (object_type, object_id, locale) DO UPDATE SET
              content_hash = EXCLUDED.content_hash,
              size = EXCLUDED.size,
              rendered_at = now()`,
          [type, id, locale, hash, png.length],
        );
        return;
      }
      await db.query(
        `INSERT INTO og_images (object_type, object_id, content_hash, size)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (object_type, object_id) DO UPDATE SET
            content_hash = EXCLUDED.content_hash,
            size = EXCLUDED.size,
            rendered_at = now()`,
        [type, id, hash, png.length],
      );
    });
  }

  /**
   * Pointers first, so the endpoint stops serving at once (translations go
   * with the row they reference), then every PNG stored for the object under
   * any hash. True when a pointer existed.
   */
  async remove(type: string, id: string) {
    const { client, bucket } = this.bucket();
    // A SELECT around the DELETE: TypeORM returns [rows, count] for a bare DELETE.
    const [{ removed }]: { removed: number }[] = await this.db.query(
      `WITH gone AS (
        DELETE FROM og_images WHERE object_type = $1 AND object_id = $2
        RETURNING 1
      ) SELECT count(*)::int AS removed FROM gone`,
      [type, id],
    );
    const Prefix = `${OG_KEY_PREFIX}/${type}/${encodeURIComponent(id)}/`;
    let ContinuationToken: string | undefined;
    do {
      const page = await client.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix, ContinuationToken }),
      );
      const keys = (page.Contents ?? []).flatMap(({ Key }) =>
        Key ? [{ Key }] : [],
      );
      if (keys.length)
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: keys, Quiet: true },
          }),
        );
      ContinuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (ContinuationToken);
    return removed > 0;
  }

  /**
   * Deletes PNGs that are no object's current image in any language and are
   * older than `OG_CLEANUP_MIN_AGE_MS`. Without `deletes` it only counts them.
   */
  async cleanup({
    deletes,
    maxDeletes = OG_CLEANUP_MAX_DELETES,
    now = Date.now(),
  }: {
    deletes: boolean;
    maxDeletes?: number;
    now?: number;
  }): Promise<OgCleanupReport> {
    const { client, bucket } = this.bucket();
    const report: OgCleanupReport = {
      deletes,
      scanned: 0,
      unused: 0,
      unusedBytes: 0,
      deleted: 0,
    };
    let ContinuationToken: string | undefined;
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: `${OG_KEY_PREFIX}/`,
          ContinuationToken,
        }),
      );
      const files = page.Contents ?? [];
      report.scanned += files.length;
      const old = files.flatMap(({ Key, Size, LastModified }) => {
        const hash = Key && IMAGE_KEY.exec(Key)?.[1];
        return hash &&
          LastModified &&
          now - LastModified.getTime() > OG_CLEANUP_MIN_AGE_MS
          ? [{ Key, hash, size: Size ?? 0 }]
          : [];
      });
      if (old.length)
        await this.db.transaction(async (db) => {
          if (deletes)
            await db.query('SELECT pg_advisory_xact_lock($1)', [OG_STORE_LOCK]);
          const rows: { type: string; id: string; hash: string }[] =
            await db.query(
              `SELECT object_type AS type, object_id AS id, content_hash AS hash
                 FROM og_images WHERE content_hash = ANY($1)
               UNION
               SELECT object_type, object_id, content_hash
                 FROM og_image_translations WHERE content_hash = ANY($1)`,
              [old.map(({ hash }) => hash)],
            );
          const current = new Set(
            rows.map(({ type, id, hash }) => ogImageKey(type, id, hash)),
          );
          const unused = old.filter(({ Key }) => !current.has(Key));
          report.unused += unused.length;
          report.unusedBytes += unused.reduce((sum, { size }) => sum + size, 0);
          const batch = unused.slice(0, maxDeletes - report.deleted);
          if (!deletes || !batch.length) return;
          const { Errors } = await client.send(
            new DeleteObjectsCommand({
              Bucket: bucket,
              Delete: {
                Objects: batch.map(({ Key }) => ({ Key })),
                Quiet: true,
              },
            }),
          );
          if (Errors?.length)
            throw new Error(
              `OG cleanup could not delete ${Errors.length} files: ${Errors[0].Code ?? 'unknown error'}`,
            );
          report.deleted += batch.length;
        });
      ContinuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (ContinuationToken);
    return report;
  }

  onModuleDestroy() {
    this.client?.destroy();
  }
}
