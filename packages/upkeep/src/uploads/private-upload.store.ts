import {
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';

/** Private S3-compatible RustFS objects. Never exposes presigned URLs or ACLs. */
@Injectable()
export class PrivateUploadStore implements OnModuleDestroy {
  private client?: S3Client;
  constructor(private readonly config: ConfigService) {}
  private settings() {
    const endpoint = this.config.get<string>('RUSTFS_ENDPOINT');
    const bucket = this.config.get<string>('RUSTFS_BUCKET');
    const accessKeyId = this.config.get<string>('RUSTFS_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('RUSTFS_SECRET_ACCESS_KEY');
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey)
      throw new ServiceUnavailableException(
        'File storage is unavailable. Try again later.',
      );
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
  async put(key: string, bytes: Buffer, mediaType: string) {
    const { client, bucket } = this.settings();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentLength: bytes.length,
        ContentType: mediaType,
      }),
    );
  }
  async get(key: string): Promise<Readable> {
    const { client, bucket } = this.settings();
    const result = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    if (!result.Body) throw new Error('Missing object body');
    return result.Body as Readable;
  }
  async remove(key: string) {
    const { client, bucket } = this.settings();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
  onModuleDestroy() {
    this.client?.destroy();
  }
}
