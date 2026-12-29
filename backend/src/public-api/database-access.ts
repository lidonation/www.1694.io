import { setTimeout as sleep } from 'node:timers/promises';
import type { DataSource } from 'typeorm';

/**
 * All that `/v1` may read. Add a table together with the route that needs it, and
 * never one that holds notes, sessions, addresses or other private data.
 */
export const READABLE_TABLES = [
  'migrations',
  'funding_groups',
  'funding_cycles',
  'funding_cycle_actions',
  // The live `public-api` switch.
  'runtime_config_revision',
  'runtime_config_source',
  'constitution_texts',
  'committee_member_names',
];

/** Whether the database has every migration of this image. A newer one is fine. */
async function schemaReady(dataSource: DataSource): Promise<boolean> {
  const [{ exists }] = await dataSource.query<[{ exists: boolean }]>(
    `SELECT to_regclass('public.migrations') IS NOT NULL
       AND has_table_privilege('public.migrations', 'SELECT') AS exists`,
  );
  if (!exists) return false;
  const rows = await dataSource.query<{ name: string }[]>(
    'SELECT name FROM public.migrations',
  );
  const applied = new Set(rows.map(({ name }) => name));
  return dataSource.migrations.every((migration) =>
    applied.has(migration.name ?? migration.constructor.name),
  );
}

/**
 * Run as the owner: makes the list above the whole access of `role`. False while
 * the schema or the role is not there yet.
 */
export async function grantReadAccess(
  owner: DataSource,
  role: string,
): Promise<boolean> {
  if (!/^[a-z_][a-z0-9_]*$/.test(role))
    throw new Error('The public API role needs a plain lowercase name');
  if (!(await schemaReady(owner))) return false;
  const roles = await owner.query<unknown[]>(
    'SELECT 1 FROM pg_roles WHERE rolname = $1',
    [role],
  );
  if (!roles.length) return false;
  const tables = READABLE_TABLES.map((table) => `public.${table}`).join(', ');
  await owner.transaction(async (tx) => {
    await tx.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`);
    await tx.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${role}`);
    await tx.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await tx.query(`GRANT SELECT ON ${tables} TO ${role}`);
  });
  return true;
}

/** Run as the public API's own role: whether its pod can start. */
export async function accessReady(reader: DataSource): Promise<boolean> {
  if (!(await schemaReady(reader))) return false;
  const [{ readable }] = await reader.query<[{ readable: boolean }]>(
    `SELECT bool_and(has_table_privilege('public.' || name, 'SELECT')) AS readable
     FROM unnest($1::text[]) AS name`,
    [READABLE_TABLES],
  );
  return readable;
}

/** Tries until `ready` says yes. A database that cannot be reached yet counts as no. */
export async function waitUntil(
  dataSource: DataSource,
  ready: (dataSource: DataSource) => Promise<boolean>,
  pollMs = 2000,
): Promise<void> {
  let last = '';
  for (;;) {
    let reason = 'the schema or the role is not ready';
    try {
      if (!dataSource.isInitialized) await dataSource.initialize();
      if (await ready(dataSource)) break;
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
    if (reason !== last) console.log(`Waiting: ${reason}`);
    last = reason;
    await sleep(pollMs);
  }
  await dataSource.destroy();
}
