// Maintains the app-database side of the CMS app models (docs/specs/cms-app-models.md).
//   snapshot  rewrite src/app-models/schema.json from a fully migrated app database (APP_MODELS_DATABASE_URL)
//   grants    print SQL that limits the CMS read-only login to SELECT on the exposed columns of the app models
//   apply     run that SQL as the app database owner (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD); each deploy does this
import { writeFileSync } from 'node:fs';
import { tsImport } from 'tsx/esm/api';
import pg from 'pg';

const [command, role = 'cms_governance_ro'] = process.argv.slice(2);
const { readSchema } = await tsImport('../src/app-models/schema.ts', import.meta.url);

const quote = (name) => `"${name}"`;

/** The grant statements. Given the live schema, they skip what the app has not migrated yet and list it in `missing`. */
async function grantStatements(live) {
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error('Invalid role name');
  const { appModels } = await tsImport('../src/app-models/registry.ts', import.meta.url);
  const missing = [];
  const models = appModels.flatMap(({ table, columns, key }) => {
    if (live && !live[table]) return missing.push(table), [];
    const names = columns.map(({ name }) => name);
    const present = names.filter((name) => !live || Object.hasOwn(live[table].columns, name));
    missing.push(...names.filter((name) => !present.includes(name)).map((name) => `${table}.${name}`));
    // Models without a usable key are addressed by ctid, which needs its own grant.
    return [{ table, columns: key.length ? present : [...present, 'ctid'] }];
  });
  if (!models.length) throw new Error('None of the app model tables exist in this database');
  // Revoking a table also revokes its columns, so a column withheld later stops being readable.
  const statements = [
    'BEGIN;',
    `REVOKE SELECT ON ${models.map(({ table }) => `public.${quote(table)}`).join(', ')} FROM ${role};`,
    ...models.filter(({ columns }) => columns.length).map(({ table, columns }) =>
      `GRANT SELECT (${columns.map(quote).join(', ')}) ON public.${quote(table)} TO ${role};`),
    'COMMIT;',
  ];
  return { statements, missing, tables: models.length };
}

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
  console.log((await grantStatements()).statements.join('\n'));
} else if (command === 'apply') {
  const client = new pg.Client({ connectionTimeoutMillis: 5000, statement_timeout: 30000 });
  // PostgreSQL only warns when the login may not grant something, and then grants nothing.
  const warnings = [];
  client.on('notice', ({ severity, message }) => { if (severity === 'WARNING') warnings.push(message); });
  await client.connect();
  try {
    const live = await readSchema((text) => client.query(text).then(({ rows }) => rows));
    const { statements, missing, tables } = await grantStatements(live);
    for (const statement of statements) {
      if (statement === 'COMMIT;' && warnings.length) throw new Error(`Nothing was granted: ${[...new Set(warnings)].join('; ')}`);
      await client.query(statement);
    }
    console.log(`${role} can read the exposed columns of ${tables} tables`);
    if (missing.length) {
      console.error(`Not in the app database yet, so not granted: ${missing.join(', ')}. Deploy the app's migrations, then run this again.`);
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
} else {
  console.error('Usage: node scripts/app-models.mjs snapshot | grants [role] | apply [role]');
  process.exit(1);
}
