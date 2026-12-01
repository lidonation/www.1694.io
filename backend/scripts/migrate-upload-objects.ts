import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { PrivateUploadStore } from '../src/attachment/private-upload.store';
import { migrateLegacyUploads } from '../src/attachment/migrate-legacy-uploads';

async function main() {
  dotenv.config({ quiet: true });
  if (process.env.UPLOAD_MIGRATION_ACK !== 'backup-verified-private-bucket') {
    console.error(
      'Review the guarded-upload runbook and acknowledge the verified backup and private bucket.',
    );
    process.exitCode = 1;
    return;
  }
  const config = new ConfigService(process.env);
  const db = new DataSource({
    type: 'postgres',
    host: config.get<string>('DATABASE_HOST'),
    port: Number(config.get<string>('DATABASE_PORT') || 5432),
    username: config.get<string>('DATABASE_USERNAME'),
    password: config.get<string>('DATABASE_PASSWORD'),
    database: config.get<string>('DATABASE_NAME'),
    entities: [],
    migrationsRun: false,
    logging: false,
  });
  const store = new PrivateUploadStore(config);
  try {
    await db.initialize();
    console.log(JSON.stringify(await migrateLegacyUploads(db, store)));
  } finally {
    store.onModuleDestroy();
    if (db.isInitialized) await db.destroy();
  }
}
void main().catch(() => {
  console.error(
    'Upload object migration did not complete. Verify the backup, private storage and database configuration; retry with the same database and bucket.',
  );
  process.exitCode = 1;
});
