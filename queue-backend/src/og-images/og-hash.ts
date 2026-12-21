import { createHash } from 'node:crypto';

/**
 * Version of the shared frame (fonts, layout, renderer). Bump it when every
 * image must re-render; a single type bumps its own `version` instead.
 */
export const OG_TEMPLATE_VERSION = 1;

/** JSON with object keys sorted, so key order never changes the hash. */
export function stableJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'bigint') return JSON.stringify(value.toString());
    return JSON.stringify(value);
  }
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  // Map, Set, Buffer and class instances would all serialise to `{}` and
  // collide, so a changed figure would never re-render.
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    throw new TypeError(
      `OG hash input must be plain data, got ${value.constructor?.name ?? 'object'}`,
    );
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

/** 32 hex chars of sha256 over template version, type version and the figures. */
export function ogContentHash(
  input: unknown,
  typeVersion = 1,
  templateVersion = OG_TEMPLATE_VERSION,
) {
  return createHash('sha256')
    .update(stableJson({ t: templateVersion, v: typeVersion, d: input }))
    .digest('hex')
    .slice(0, 32);
}
