import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migratedDatabase } from '../../test/migrated-database';

type ReadSchema = (
  run: (text: string) => Promise<unknown>,
) => Promise<Record<string, unknown>>;

const cmsModels = resolve(__dirname, '../../../cms/src/app-models');
const url = process.env.FUNDING_TEST_DATABASE_URL;

// The CMS shows every app table (docs/specs/cms-app-models.md). A migration that
// changes a table must refresh the committed schema and register new tables.
describe.skipIf(!url)('CMS app models (Postgres)', () => {
  let app: Awaited<ReturnType<typeof migratedDatabase>>;

  beforeAll(async () => {
    app = await migratedDatabase(url, 'cms_models');
  }, 120_000);
  afterAll(() => app?.drop());

  it('match cms/src/app-models/schema.json (run `npm run app-models snapshot` in cms/)', async () => {
    const committed = JSON.parse(
      readFileSync(resolve(cmsModels, 'schema.json'), 'utf8'),
    ) as Record<string, unknown>;
    // Imported by path: the CMS is a separate package outside this rootDir.
    const { readSchema } = (await import(resolve(cmsModels, 'schema.ts'))) as {
      readSchema: ReadSchema;
    };
    expect(await readSchema((text) => app.db.query(text))).toEqual(committed);
  });
});
