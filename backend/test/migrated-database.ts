import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DataSource, type MigrationInterface } from 'typeorm';

const migrationFile = /^\d+[^/]*(?<!\.spec)(?<!\.d)\.ts$/;

async function loadMigrations(directory: string) {
  const files = readdirSync(directory, {
    recursive: true,
    encoding: 'utf8',
  }).filter((file) => migrationFile.test(file.split('/').at(-1) ?? ''));
  const modules = await Promise.all(
    files.map((file) => import(join(directory, file))),
  );
  return modules.flatMap((module: Record<string, unknown>) =>
    Object.values(module).filter(
      (value): value is new () => MigrationInterface =>
        typeof value === 'function' &&
        'up' in ((value.prototype as object | undefined) ?? {}),
    ),
  );
}

/** A new database of its own, with every migration applied. */
export async function migratedDatabase(url: string, prefix: string) {
  const database = `${prefix}_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE DATABASE ${database}`);
  const target = new URL(url);
  target.pathname = `/${database}`;
  const db = new DataSource({
    type: 'postgres',
    url: target.href,
    migrations: await loadMigrations(resolve(__dirname, '../src/migrations')),
    migrationsTransactionMode: 'each',
  });
  const drop = async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP DATABASE IF EXISTS ${database}`);
    await admin.destroy();
  };
  try {
    await db.initialize();
    await db.runMigrations();
  } catch (error) {
    await drop();
    throw error;
  }
  return { db, drop };
}
