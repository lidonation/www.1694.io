// Read-only views of off-chain data the app syncs but never edits
// (docs/specs/cms-external-models.md R3). The login can only SELECT these tables.
import { Pool } from 'pg';
import { ExternalModelError } from './errors';

export interface OffchainConfig { host: string; port: number; database: string; user: string; password: string }
interface View { table: string; columns: string[]; sorts: string[]; filters: Record<string, string> }

const scope = { group: 'group_slug', cycle: 'cycle_slug' };

export const offchainViews = {
  sources: {
    table: 'budget_upstream_source',
    columns: ['group_slug', 'cycle_slug', 'module_vote_slug', 'ballot_id', 'last_success_at', 'last_attempt_at', 'last_error', 'frozen_at'],
    sorts: ['group_slug', 'cycle_slug', 'last_success_at', 'last_attempt_at'],
    filters: scope,
  },
  proposals: {
    table: 'budget_upstream_proposal',
    columns: ['group_slug', 'cycle_slug', 'module_proposal_id', 'ballot_proposal_id', 'payload', 'upstream_updated_at', 'read_at', 'withdrawn'],
    sorts: ['group_slug', 'cycle_slug', 'upstream_updated_at', 'read_at'],
    filters: { ...scope, proposal: 'ballot_proposal_id' },
  },
  results: {
    table: 'budget_upstream_result',
    columns: ['group_slug', 'cycle_slug', 'ballot_proposal_id', 'state', 'options', 'participation', 'certified_at', 'certified_version', 'read_at'],
    sorts: ['group_slug', 'cycle_slug', 'certified_at', 'read_at'],
    filters: { ...scope, proposal: 'ballot_proposal_id', state: 'state' },
  },
  recertifications: {
    table: 'budget_upstream_recertification',
    columns: ['group_slug', 'cycle_slug', 'observed_day', 'observed_version'],
    sorts: ['group_slug', 'cycle_slug', 'observed_day'],
    filters: scope,
  },
  votes: {
    table: 'budget_upstream_voter_vote',
    columns: ['group_slug', 'cycle_slug', 'ballot_id', 'drep_id', 'proposal_id', 'vote', 'voting_power', 'read_at'],
    sorts: ['drep_id', 'voting_power', 'read_at'],
    filters: { ...scope, proposal: 'proposal_id', drep: 'drep_id' },
  },
} satisfies Record<string, View>;
export type OffchainView = keyof typeof offchainViews;

export const offchainTables = Object.values(offchainViews).map(({ table }) => table);

const badRequest = (message: string) => new ExternalModelError('bad_request', 400, message);
const pageSize = /^([1-9]|[1-9][0-9]|1[0-9][0-9]|200)$/;
const offsetValue = /^(0|[1-9][0-9]{0,6})$/;

export function isOffchainView(view: string): view is OffchainView {
  return Object.hasOwn(offchainViews, view);
}

export function offchainConfig(env: Record<string, string | undefined> = process.env): OffchainConfig | null {
  const keys = ['CMS_EXTERNAL_DB_HOST', 'CMS_EXTERNAL_DB_PORT', 'CMS_EXTERNAL_DB_NAME', 'CMS_EXTERNAL_DB_USER', 'CMS_EXTERNAL_DB_PASSWORD'];
  const present = keys.filter((key) => env[key]);
  if (present.length === 0) return null;
  const port = Number(env.CMS_EXTERNAL_DB_PORT);
  if (present.length !== keys.length || !Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('CMS external database needs host, port, name, user and password together');
  const [host, , database, user, password] = keys.map((key) => env[key] as string);
  return { host, port, database, user, password };
}

export function offchainQuery(view: string, params: Record<string, string>) {
  if (!isOffchainView(view)) throw badRequest('Unknown off-chain view.');
  const spec: View = offchainViews[view];
  const values: unknown[] = [];
  const where: string[] = [];
  for (const [param, column] of Object.entries(spec.filters)) {
    const value = params[param];
    if (value === undefined) continue;
    if (!/^[^\0]{1,200}$/.test(value)) throw badRequest(`Invalid ${param}.`);
    values.push(value);
    where.push(`${column} = $${values.length}`);
  }
  const sort = params.sort ?? `-${spec.sorts.at(-1)}`;
  const column = sort.replace(/^-/, '');
  if (!spec.sorts.includes(column)) throw badRequest('Invalid sort.');
  const limit = params.limit ?? '50';
  const offset = params.offset ?? '0';
  if (!pageSize.test(limit) || !offsetValue.test(offset)) throw badRequest('Invalid page.');
  values.push(Number(limit), Number(offset));
  const text = `SELECT ${spec.columns.join(', ')} FROM ${spec.table}` +
    (where.length ? ` WHERE ${where.join(' AND ')}` : '') +
    ` ORDER BY ${column} ${sort.startsWith('-') ? 'DESC' : 'ASC'} LIMIT $${values.length - 1} OFFSET $${values.length}`;
  return { text, values };
}

let pool: Pool | undefined;

export function sharedPool(config: OffchainConfig) {
  pool ??= new Pool({ ...config, max: 3, connectionTimeoutMillis: 3000, statement_timeout: 5000, idleTimeoutMillis: 30000 })
    .on('error', () => undefined);
  return pool;
}

/** Separates a missing grant, which Ops must fix, from an outage. */
export function databaseError(error: unknown) {
  return (error as { code?: string } | null)?.code === '42501'
    ? new ExternalModelError('external_db_denied', 503, 'Permission denied: the CMS database login has no grant for this data. Run the CMS app model grants (cms/README.md).')
    : new ExternalModelError('external_db_unavailable', 503, 'The app database is unavailable.');
}

export async function readOffchain(config: OffchainConfig, view: string, params: Record<string, string>) {
  const query = offchainQuery(view, params);
  try {
    const { rows } = await sharedPool(config).query(query);
    return { data: rows, limit: query.values.at(-2), offset: query.values.at(-1) };
  } catch (error) {
    throw databaseError(error);
  }
}
