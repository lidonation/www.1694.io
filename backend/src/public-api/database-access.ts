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
  'entity_slugs',
  'entity_groups',
  'constitution_texts',
  'committee_member_names',
  // What a payment before governance was for. Its route and the list of MIR withdrawals read it.
  'treasury_payment_labels',
  // What reviewers confirmed about treasury projects, without who or why (#942).
  'treasury_reviewed_matches',
  'treasury_confirmed_kinds',
  'treasury_milestone',
];

/**
 * Tables that also hold something private, such as the evidence a reviewer wrote
 * down: only these columns can be read. A draft proposal is stored without its text.
 */
export const READABLE_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  entities: ['id', 'slug', 'kind'],
  entity_merges: ['entity_id', 'into_entity_id'],
  entity_details: ['entity_id', 'field', 'value', 'recorded_on'],
  entity_governance_actions: ['entity_id', 'network', 'action_ref', 'role'],
  entity_proposals: [
    'entity_id',
    'network',
    'proposal_source',
    'proposal_id',
    'recorded_on',
  ],
  budget_upstream_source: [
    'group_slug',
    'cycle_slug',
    'module_vote_slug',
    'last_success_at',
    'frozen_at',
  ],
  budget_upstream_proposal: [
    'group_slug',
    'cycle_slug',
    'module_proposal_id',
    'ballot_proposal_id',
    'payload',
    'read_at',
    'upstream_updated_at',
    'withdrawn',
  ],
  budget_upstream_result: [
    'group_slug',
    'cycle_slug',
    'ballot_proposal_id',
    'options',
    'participation',
    'state',
    'certified_at',
  ],
  treasury_contract: [
    'network',
    'instance_id',
    'label',
    'read_block',
    'read_at',
    'unbalanced_since',
  ],
  treasury_project: [
    'network',
    'instance_id',
    'funding_output',
    'project_id',
    'title',
    'is_test',
  ],
  treasury_transaction: [
    'network',
    'instance_id',
    'tx_hash',
    'block_height',
    'block_index',
    'block_time',
  ],
  // Without the address that was paid.
  treasury_contract_movement: [
    'network',
    'instance_id',
    'tx_hash',
    'kind',
    'asset',
    'amount',
    'funding_output',
  ],
};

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
 * Run as the owner: makes the lists above the whole access of `role`. False while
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
    for (const [table, columns] of Object.entries(READABLE_COLUMNS))
      await tx.query(
        `GRANT SELECT (${columns.join(',')}) ON public.${table} TO ${role}`,
      );
  });
  return true;
}

/** Run as the public API's own role: whether its pod can start. */
export async function accessReady(reader: DataSource): Promise<boolean> {
  if (!(await schemaReady(reader))) return false;
  const [{ readable }] = await reader.query<[{ readable: boolean }]>(
    `SELECT (SELECT bool_and(has_table_privilege('public.' || name, 'SELECT'))
         FROM unnest($1::text[]) AS name)
       AND (SELECT bool_and(has_column_privilege('public.' || t.name, c.name, 'SELECT'))
         FROM jsonb_each($2::jsonb) AS t(name,columns), jsonb_array_elements_text(t.columns) AS c(name)) AS readable`,
    [READABLE_TABLES, JSON.stringify(READABLE_COLUMNS)],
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
