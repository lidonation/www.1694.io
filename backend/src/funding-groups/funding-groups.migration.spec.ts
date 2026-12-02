import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import catalogue from './data/catalogue.json';
import {
  validateCatalogue,
  writeFundingCatalogue,
} from './funding-groups.seed';

const initialCatalogueSha256 =
  '6515dccb5aab19793fba9114d60c98079b9347dd7a04616b2b58736ee281417f';

describe('initial funding migration inputs', () => {
  it('keeps the catalogue loaded by 1796175000000-FundingGroups byte-for-byte unchanged', () => {
    const bytes = readFileSync(resolve(__dirname, 'data/catalogue.json'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      initialCatalogueSha256,
    );
  });

  it('stores the catalogue exactly as validated, so the raw migration load matches a seed import', () => {
    expect(validateCatalogue(catalogue)).toEqual(catalogue);
  });

  it('migration does not depend on the evolving seed helper or runtime schema', () => {
    const source = readFileSync(
      resolve(__dirname, '../migrations/1796175000000-FundingGroups.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/funding-groups\.(seed|schema)/);
  });
});

describe('writeFundingCatalogue', () => {
  it('writes each cycle membership with one statement regardless of action count', async () => {
    const query = vi
      .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValue([]);
    const data = validateCatalogue(catalogue);
    await writeFundingCatalogue(
      { query } as unknown as Parameters<typeof writeFundingCatalogue>[0],
      data,
    );
    const actionInserts = query.mock.calls.filter(([sql]) =>
      sql.includes('INSERT INTO funding_cycle_actions'),
    );
    expect(actionInserts).toHaveLength(data.cycles.length);
    expect(
      actionInserts.map(
        ([, params]) => (JSON.parse(params?.[2] as string) as unknown[]).length,
      ),
    ).toEqual(data.cycles.map((c) => c.actions.length));
  });
});
