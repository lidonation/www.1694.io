import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const data = join(__dirname, 'data');
const records = readdirSync(data).filter(
  (file) =>
    file.endsWith('.json') &&
    // Immutable source snapshot; not published as a funding group record.
    file !== 'research-2026-11-19.json' &&
    // Verbatim Ekklesia evidence, not editorial funding-group copy. Rewriting it
    // would invalidate the certified fingerprint; public projections are tested separately.
    !file.startsWith('upstream-'),
);

function findResearchWording(value: unknown, path = '$'): string[] {
  if (typeof value === 'string')
    return /the research/i.test(value) ? [path] : [];
  if (Array.isArray(value))
    return value.flatMap((entry, index) =>
      findResearchWording(entry, `${path}[${index}]`),
    );
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, entry]) =>
      findResearchWording(entry, `${path}.${key}`),
    );
  return [];
}

describe('funding group visitor copy (spec 09, criterion 27)', () => {
  it.each(records)('%s omits research wording', (file) => {
    const record: unknown = JSON.parse(readFileSync(join(data, file), 'utf8'));
    expect(findResearchWording(record)).toEqual([]);
  });
});
