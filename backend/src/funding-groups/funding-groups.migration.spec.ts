import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import catalogue from './data/catalogue.json';
import current from './data/catalogue-v3.json';
import { historicalCatalogueSchema } from './funding-groups.schema';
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
    expect(historicalCatalogueSchema.parse(catalogue)).toEqual(catalogue);
  });

  it('keeps the forward migration catalogue frozen', () => {
    const bytes = readFileSync(resolve(__dirname, 'data/catalogue-v2.json'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      '19dcc3ee98efa952946467a49e350ea2d07ffde2a6ff10adf0e159096e5aff31',
    );
  });
  it('current catalogue declares exactly the reviewed Intersect upstream sources', () => {
    const sources = new Map(
      current.cycles.flatMap((cycle) =>
        'upstream' in cycle
          ? [[`${cycle.groupSlug}/${cycle.slug}`, cycle.upstream]]
          : [],
      ),
    );
    expect(Object.fromEntries(sources)).toEqual({
      'intersect/2025-cardano-budget': {
        ballotId: '680d1b63565577986442d123',
      },
      'intersect/cardano-budget-2026': {
        moduleVoteSlug: 'cardano-budget-2026',
        ballotId: '6a1512d782978c99456fe6de',
      },
    });
  });
  it('current catalogue round-trips exactly, with independent PRAGMA and unverified Amaru roles', () => {
    const parsed = validateCatalogue(current);
    expect(parsed).toEqual(current);
    const pragma = parsed.groups.find((g) => g.slug === 'pragma');
    expect(pragma).toMatchObject({
      fundingModel: 'not-applicable',
      reportedFigures: [],
      mechanism: null,
      fundingRoles: {
        recipient: { status: 'none' },
        administrator: { status: 'none' },
      },
    });
    expect(parsed.cycles.some((c) => c.groupSlug === 'pragma')).toBe(false);
    expect(
      parsed.groups.find((g) => g.slug === 'amaru')?.fundingRoles,
    ).toMatchObject({
      recipient: { status: 'unresolved' },
      administrator: { status: 'unresolved' },
    });
    expect(pragma?.sources.map((source) => source.key)).toEqual([
      'pragma_site',
      'spec15',
    ]);
    expect(
      pragma?.evidence.every((e) => !e.sources.includes('amaru_treasury')),
    ).toBe(true);
    expect(pragma?.relationships[0]).toMatchObject({
      type: 'related-project',
      groupSlug: 'amaru',
    });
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
    const data = validateCatalogue(current);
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
