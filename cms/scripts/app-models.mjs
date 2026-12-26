// Maintains the app-database side of the CMS app models (docs/specs/cms-app-models.md).
//   snapshot  rewrite src/app-models/schema.json from a fully migrated app database (APP_MODELS_DATABASE_URL)
//   grants    print SQL that limits the CMS read-only login to SELECT on the exposed columns of the app models
import { writeFileSync } from 'node:fs';
import { tsImport } from 'tsx/esm/api';
import pg from 'pg';

const [command, role = 'cms_governance_ro'] = process.argv.slice(2);
const { readSchema } = await tsImport('../src/app-models/schema.ts', import.meta.url);

if (command === 'snapshot') {
  const connectionString = process.env.APP_MODELS_DATABASE_URL;
  if (!connectionString) throw new Error('Set APP_MODELS_DATABASE_URL to a fully migrated app database');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const tables = await readSchema((text) => client.query(text).then(({ rows }) => rows));
    const lines = Object.entries(tables).map(([name, table]) => `  ${JSON.stringify(name)}: ${JSON.stringify(table)}`);
    writeFileSync(new URL('../src/app-models/schema.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
    console.log(`${lines.length} tables`);
  } finally {
    await client.end();
  }
} else if (command === 'grants') {
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error('Invalid role name');
  const { appModels } = await tsImport('../src/app-models/registry.ts', import.meta.url);
  const quote = (name) => `"${name}"`;
  // Revoking a table also revokes its columns, so a column withheld later stops being readable.
  console.log(`BEGIN;\nREVOKE SELECT ON ${appModels.map(({ table }) => `public.${quote(table)}`).join(', ')} FROM ${role};`);
  for (const { table, columns, key } of appModels)
    // Models without a usable key are addressed by ctid, which needs its own grant.
    console.log(`GRANT SELECT (${[...columns.map(({ name }) => name), ...key.length ? [] : ['ctid']].map(quote).join(', ')}) ON public.${quote(table)} TO ${role};`);
  console.log('COMMIT;');
} else {
  console.error('Usage: node scripts/app-models.mjs snapshot | grants [role]');
  process.exit(1);
}
