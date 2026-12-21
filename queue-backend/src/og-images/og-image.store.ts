import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DataSource } from 'typeorm';
import { ogImageKey } from './queue';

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

  async latestHash(type: string, id: string): Promise<string | null> {
    const rows: { content_hash: string }[] = await this.db.query(
      'SELECT content_hash FROM og_images WHERE object_type = $1 AND object_id = $2',
      [type, id],
    );
    return rows[0]?.content_hash ?? null;
  }

  /** Bytes first, then the pointer, so a stored hash always has an image. */
  async save(type: string, id: string, hash: string, png: Buffer) {
    const { client, bucket } = this.bucket();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: ogImageKey(type, id, hash),
        Body: png,
        ContentLength: png.length,
        ContentType: 'image/png',
      }),
    );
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

  onModuleDestroy() {
    this.client?.destroy();
  }
}
