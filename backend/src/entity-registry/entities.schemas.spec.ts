import { describe, expect, it } from 'vitest';
import { entitiesQuerySchema } from './entities.schemas';

describe('entity directory query', () => {
  it('defaults to page one and largest Awarded first, trims name search and strips unsupported controls', () => {
    expect(entitiesQuerySchema.parse({})).toEqual({
      q: '',
      page: 1,
      limit: 24,
      sort: 'awarded',
      currency: 'ADA',
    });
    expect(
      entitiesQuerySchema.parse({ q: '  aLPha  ', pageSize: 1, sort: 'money' }),
    ).toEqual({
      q: 'aLPha',
      page: 1,
      limit: 24,
      sort: 'awarded',
      currency: 'ADA',
    });
    expect(entitiesQuerySchema.parse({ q: '   ' }).q).toBe('');
  });
  it('accepts each kind, profile, page and their combination', () => {
    for (const kind of [
      'organisation',
      'company',
      'open_source_project',
      'dao',
      'member_based_organisation',
      'community_group',
      'person',
    ])
      expect(entitiesQuerySchema.parse({ kind }).kind).toBe(kind);
    for (const profile of ['claimed', 'unclaimed'])
      expect(entitiesQuerySchema.parse({ profile }).profile).toBe(profile);
    expect(
      entitiesQuerySchema.parse({
        q: ' Ada ',
        kind: 'person',
        profile: 'claimed',
        page: '99',
      }),
    ).toEqual({
      q: 'Ada',
      kind: 'person',
      profile: 'claimed',
      page: 99,
      limit: 24,
      sort: 'awarded',
      currency: 'ADA',
    });
  });
  it.each([
    'name',
    'proposals',
    'off-chain-proposals',
    'awarded',
    'paid',
    'received',
    'administered',
    'last-award',
  ])('sorts by %s in both directions', (sort) => {
    for (const dir of ['asc', 'desc'])
      expect(entitiesQuerySchema.parse({ sort, dir })).toMatchObject({
        sort,
        dir,
      });
    expect(entitiesQuerySchema.parse({ sort }).dir).toBeUndefined();
  });
  it('takes a currency and a page of up to 100 rows', () => {
    expect(
      entitiesQuerySchema.parse({ currency: 'USDM', limit: '100' }),
    ).toMatchObject({ currency: 'USDM', limit: 100 });
  });
  it.each([
    ['kind', 'unknown'],
    ['profile', 'wallet_linked'],
    ['page', '0'],
    ['page', '-1'],
    ['page', '1.2'],
    ['page', ['1', '2']],
    ['kind', ['person', 'dao']],
    ['profile', ['claimed', 'unclaimed']],
    ['q', ['a', 'b']],
    ['q', 'a'.repeat(513)],
    ['page', '9007199254740991'],
    ['limit', '0'],
    ['limit', '101'],
    ['limit', '1.5'],
    ['dir', 'up'],
    ['currency', ''],
    ['currency', 'US DM'],
    ['currency', ['ADA', 'USDM']],
  ])('rejects invalid %s and identifies the field', (field, value) => {
    const result = entitiesQuerySchema.safeParse({ [field]: value });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual([field]);
  });
});
