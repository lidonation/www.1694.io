import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DataSource, type MigrationInterface } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type ReadSchema = (
  run: (text: string) => Promise<unknown>,
) => Promise<Record<string, unknown>>;

const cmsModels = resolve(__dirname, '../../../cms/src/app-models');
const url = process.env.FUNDING_TEST_DATABASE_URL;
const database = `cms_models_${randomUUID().replaceAll('-', '')}`;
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

// The CMS shows every app table (docs/specs/cms-app-models.md). A migration that
// changes a table must refresh the committed schema and register new tables.
describe.skipIf(!url)('CMS app models (Postgres)', () => {
  const admin = new DataSource({ type: 'postgres', url });
  let app: DataSource;

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE DATABASE ${database}`);
    const target = new URL(url);
    target.pathname = `/${database}`;
    app = new DataSource({
      type: 'postgres',
      url: target.href,
      migrations: await loadMigrations(resolve(__dirname, '../migrations')),
      migrationsTransactionMode: 'each',
    });
    await app.initialize();
    await app.runMigrations();
  }, 120_000);

  afterAll(async () => {
    if (app?.isInitialized) await app.destroy();
    await admin.query(`DROP DATABASE IF EXISTS ${database}`);
    await admin.destroy();
  });

  it('match cms/src/app-models/schema.json (run `npm run app-models snapshot` in cms/)', async () => {
    const committed = JSON.parse(
      readFileSync(resolve(cmsModels, 'schema.json'), 'utf8'),
    ) as Record<string, unknown>;
    // Imported by path: the CMS is a separate package outside this rootDir.
    const { readSchema } = (await import(resolve(cmsModels, 'schema.ts'))) as {
      readSchema: ReadSchema;
    };
    expect(await readSchema((text) => app.query(text))).toEqual(committed);
  });
});
