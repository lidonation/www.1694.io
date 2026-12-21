import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import {
  seedEntityCatalogue,
  validateEntityCatalogue,
} from '../src/entity-registry/entity-registry.seed';

async function main() {
  const args = process.argv.slice(2);
  const file =
    args.find((a) => a !== '--check') ??
    resolve(
      __dirname,
      '../src/entity-registry/data/public-record-2026-12-21-v3.json',
    );
  const data = validateEntityCatalogue(JSON.parse(readFileSync(file, 'utf8')));
  if (args.includes('--check')) {
    console.log(`Valid: ${data.entities.length} entities`);
    return;
  }
  const db = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
  });
  await db.initialize();
  try {
    const result = await seedEntityCatalogue(db, data);
    console.log(
      `Created: ${result.created} entities; added ${result.tiesAdded} ties to existing entities`,
    );
  } finally {
    await db.destroy();
  }
}
main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : 'Entity import failed');
  process.exitCode = 1;
});
