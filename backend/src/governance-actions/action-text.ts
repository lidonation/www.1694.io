import type { ActionAnchor } from 'src/governance/gateway-actions';

type Field = 'title' | 'abstract' | 'motivation' | 'rationale';

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** A JSON string, or a CIP `@value` string, at `parent[key]`. */
function jsonText(parent: unknown, key: string): string | null {
  const value = object(parent)[key];
  if (typeof value === 'string') return value;
  const at = object(value)['@value'];
  return typeof at === 'string' ? at : null;
}

/** Text from an anchor only when db-sync fetched it and its hash matched. */
export function anchorText(anchor: ActionAnchor, field: Field): string | null {
  return anchor.state === 'match'
    ? jsonText(object(anchor.document).body, field)
    : null;
}

/** Author names from a matching anchor, in order; blank or non-string names are left out. */
export function anchorAuthors(anchor: ActionAnchor): string[] {
  if (anchor.state !== 'match') return [];
  const authors = object(anchor.document).authors;
  if (!Array.isArray(authors)) return [];
  return authors
    .map((author) => jsonText(author, 'name'))
    .filter((name): name is string => !!name?.trim());
}
