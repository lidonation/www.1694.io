import { APIError, type Sort, type Where } from 'payload';
import type { AppColumn, AppModel } from './registry';

const badRequest = (message: string) => new APIError(message, 400, undefined, true);
const quote = (name: string) => `"${name}"`;
// Qualified, because a bare name in ORDER BY means the selected column: "id" would be the document id, not the table's.
const source = (name: string) => `t.${quote(name)}`;
const numeric = new Set(['int2', 'int4']);
const structured = new Set(['json', 'jsonb', '_text', '_uuid', '_int4']);

export function fieldType({ type }: AppColumn): 'checkbox' | 'date' | 'json' | 'number' | 'text' {
  if (type === 'bool') return 'checkbox';
  if (type === 'timestamptz' || type === 'timestamp') return 'date';
  if (structured.has(type)) return 'json';
  // int8 and numeric stay text: lovelace amounts can exceed what a JS number holds exactly.
  return numeric.has(type) ? 'number' : 'text';
}

const urlSafe = /^[A-Za-z0-9][\w.-]{0,199}$/;

/** A row's document id: its key when that is a single URL-safe value, otherwise the encoded key parts. */
export function documentId(parts: string[]) {
  return parts.length === 1 && urlSafe.test(parts[0]) ? parts[0] : `~${Buffer.from(JSON.stringify(parts)).toString('base64url')}`;
}

function keyParts(id: unknown, length: number): string[] | null {
  const text = String(id);
  if (!text.startsWith('~')) return length === 1 ? [text] : null;
  try {
    const parts: unknown = JSON.parse(Buffer.from(text.slice(1), 'base64url').toString());
    return Array.isArray(parts) && parts.length === length && parts.every((part) => typeof part === 'string') ? parts : null;
  } catch {
    return null;
  }
}

// ctid is only stable until the row is rewritten, which is enough to open a row from a list.
const rowPosition: AppColumn = { name: 'ctid', field: 'ctid', type: 'tid' };
const keyColumns = ({ key, columns }: AppModel) =>
  key.length ? key.map((name) => columns.find((column) => column.name === name)!) : [rowPosition];

function expression({ name, type }: AppColumn) {
  if (type === 'timestamp') return `(${source(name)} AT TIME ZONE 'UTC')`;
  return type === 'enum' ? `${source(name)}::text` : source(name);
}

/** The type a filter value is cast to. Values are always bound as text parameters. */
const castType = ({ type }: AppColumn) => type === 'timestamp' ? 'timestamptz' : type === 'enum' ? 'text' : type;

const comparisons: Record<string, string> = {
  greater_than: '>', greater_than_equal: '>=', less_than: '<', less_than_equal: '<=',
};
const list = (value: unknown) => Array.isArray(value) ? value : String(value).split(',');

export function whereClause(model: AppModel, where: Where | undefined, values: unknown[]): string {
  const bind = (value: unknown) => {
    values.push(value instanceof Date ? value.toISOString() : String(value));
    return `$${values.length}`;
  };
  const pattern = (value: unknown) => bind(`%${String(value).replace(/[\\%_]/g, '\\$&')}%`);
  const typed = (column: AppColumn, value: unknown) => `${bind(value)}::${castType(column)}`;
  const keys = keyColumns(model);

  // Compared in the key's own type, so opening a row uses the primary key index.
  const idIs = (value: unknown) => {
    const parts = keyParts(value, keys.length);
    return parts ? `(${keys.map((key, i) => `${expression(key)} = ${typed(key, parts[i])}`).join(' AND ')})` : 'FALSE';
  };
  const idMatches = (value: unknown) => `(${keys.map((key) => `${expression(key)}::text ILIKE ${pattern(value)}`).join(' OR ')})`;
  const idCondition = (operator: string, value: unknown) => {
    switch (operator) {
      case 'equals': return idIs(value);
      case 'not_equals': return `NOT ${idIs(value)}`;
      case 'in': return `(${list(value).map(idIs).join(' OR ') || 'FALSE'})`;
      case 'not_in': return `NOT (${list(value).map(idIs).join(' OR ') || 'FALSE'})`;
      case 'exists': return String(value) === 'true' ? 'TRUE' : 'FALSE';
      case 'like': case 'contains': return idMatches(value);
      case 'not_like': return `NOT ${idMatches(value)}`;
      default: throw badRequest(`Unsupported filter on ID: ${operator}.`);
    }
  };

  const condition = (column: AppColumn, operator: string, value: unknown) => {
    const target = expression(column);
    const bound = (item: unknown) => typed(column, item);
    if (operator === 'exists') return `${target} IS ${String(value) === 'true' ? 'NOT NULL' : 'NULL'}`;
    if (operator === 'like' || operator === 'contains') return `${target}::text ILIKE ${pattern(value)}`;
    if (operator === 'not_like') return `(${target} IS NULL OR ${target}::text NOT ILIKE ${pattern(value)})`;
    if (fieldType(column) === 'json') throw badRequest(`Unsupported filter on ${column.field}: ${operator}.`);
    if (operator === 'equals') return value === null ? `${target} IS NULL` : `${target} = ${bound(value)}`;
    if (operator === 'not_equals') return `${target} IS DISTINCT FROM ${value === null ? 'NULL' : bound(value)}`;
    if (operator === 'in') return `${target} IN (${list(value).map(bound).join(', ') || 'NULL'})`;
    if (operator === 'not_in') return `(${target} IS NULL OR ${target} NOT IN (${list(value).map(bound).join(', ') || 'NULL'}))`;
    if (Object.hasOwn(comparisons, operator)) return `${target} ${comparisons[operator]} ${bound(value)}`;
    throw badRequest(`Unsupported filter on ${column.field}: ${operator}.`);
  };

  const group = (clauses: Where[], joiner: string) => clauses.map(visit).filter(Boolean).map((clause) => `(${clause})`).join(joiner);
  function visit(node: Where): string {
    return Object.entries(node).map(([name, constraint]) => {
      if (/^(and|or)$/i.test(name)) return group(constraint as Where[], name.toLowerCase() === 'and' ? ' AND ' : ' OR ');
      const column = model.columns.find(({ field }) => field === name);
      if (!column && name !== 'id') throw badRequest(`Unknown field: ${name}.`);
      return Object.entries(constraint as Record<string, unknown>)
        .map(([operator, value]) => column ? condition(column, operator, value) : idCondition(operator, value)).join(' AND ');
    }).filter(Boolean).map((clause) => `(${clause})`).join(' AND ');
  }
  return where ? visit(where) : '';
}

function orderBy(model: AppModel, sort: Sort | undefined) {
  const requested = (Array.isArray(sort) ? sort : sort?.split(',') ?? []).map((entry) => entry.trim()).filter(Boolean);
  const terms = requested.flatMap((entry) => {
    const direction = entry.startsWith('-') ? ' DESC' : ' ASC';
    const name = entry.replace(/^-/, '');
    if (name === 'id') return keyColumns(model).map((key) => source(key.name) + direction);
    const column = model.columns.find(({ field }) => field === name);
    if (!column) throw badRequest(`Unknown sort field: ${name}.`);
    if (fieldType(column) === 'json') throw badRequest(`Can't sort by ${name}.`);
    // Key columns are never null, and naming a null order would stop Postgres using their index.
    return [`${source(column.name)}${direction}${model.key.includes(column.name) ? '' : ' NULLS LAST'}`];
  });
  return [...terms, ...keyColumns(model).map(({ name }) => source(name))].join(', ');
}

export interface ListArgs { where?: Where; sort?: Sort; limit?: number; offset?: number; fields?: string[] }

export function selectQuery(model: AppModel, { where, sort, limit, offset = 0, fields }: ListArgs) {
  const values: unknown[] = [];
  const condition = whereClause(model, where, values);
  const columns = model.columns.filter(({ field }) => !fields || fields.includes(field));
  const selected = [
    `ARRAY[${keyColumns(model).map((key) => `${expression(key)}::text`).join(', ')}] AS "id"`,
    // A date has no time zone, so it is read as text rather than as a local midnight.
    ...columns.map((column) => `${column.type === 'date' ? `${source(column.name)}::text` : expression(column)} AS ${quote(column.field)}`),
  ];
  let text = `SELECT ${selected.join(', ')} FROM public.${quote(model.table)} t${condition && ` WHERE ${condition}`} ORDER BY ${orderBy(model, sort)}`;
  if (limit) text += ` LIMIT $${values.push(limit)} OFFSET $${values.push(offset)}`;
  return { text, values };
}

export function countQuery(model: AppModel, where: Where | undefined) {
  const values: unknown[] = [];
  const condition = whereClause(model, where, values);
  return { text: `SELECT count(*)::int AS total FROM public.${quote(model.table)} t${condition && ` WHERE ${condition}`}`, values };
}
