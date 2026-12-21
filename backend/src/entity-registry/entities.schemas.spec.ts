import { describe, expect, it } from 'vitest';
import { entitiesQuerySchema } from './entities.schemas';

describe('entity directory query', () => {
  it('defaults to page one and largest Awarded first, trims name search and strips unsupported controls', () => {
    expect(entitiesQuerySchema.parse({})).toEqual({
      q: '',
      page: 1,
      sort: 'awarded',
    });
    expect(
      entitiesQuerySchema.parse({ q: '  aLPha  ', pageSize: 1, sort: 'money' }),
    ).toEqual({ q: 'aLPha', page: 1, sort: 'awarded' });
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
      sort: 'awarded',
    });
    for (const sort of ['name', 'proposals', 'awarded'])
      expect(entitiesQuerySchema.parse({ sort }).sort).toBe(sort);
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
  ])('rejects invalid %s and identifies the field', (field, value) => {
    const result = entitiesQuerySchema.safeParse({ [field]: value });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual([field]);
  });
});
