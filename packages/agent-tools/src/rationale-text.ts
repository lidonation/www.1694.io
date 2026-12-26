const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object';

/** A text, or a JSON-LD `@value` text; null when blank. */
function written(value: unknown): string | null {
  const text = isRecord(value) ? value['@value'] : value;
  return typeof text === 'string' && text.trim()
    ? text.replace(/\\n/g, '\n')
    : null;
}

/** Fields that hold the whole text, in the order they are preferred. */
const wholeText = ['comment', 'text', 'rationale', 'body', 'content'];
/** The parts of a CIP-136 rationale, in the order of that standard. */
const parts = [
  'summary',
  'rationaleStatement',
  'precedentDiscussion',
  'counterargumentDiscussion',
  'conclusion',
];

/**
 * The author's text in a vote rationale file, or null when it holds none we
 * can show. The site shows the same text.
 */
export function rationaleText(metadata: unknown): string | null {
  const body =
    isRecord(metadata) && 'body' in metadata ? metadata.body : metadata;
  if (!isRecord(body) || '@value' in body) return written(body);
  for (const field of wholeText) {
    const text = written(body[field]);
    if (text) return text;
  }
  return (
    parts.flatMap((field) => written(body[field]) ?? []).join('\n\n') || null
  );
}
