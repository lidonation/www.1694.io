import { describe, expect, it } from 'vitest';
import { governanceActionsQuerySchema } from './governance-actions.schemas';

describe('governance action list query', () => {
  it('defaults to ten and newest; accepts each public enum value', () => {
    expect(governanceActionsQuerySchema.parse({})).toEqual({
      q: '',
      sort: 'newest',
      page: 1,
      pageSize: 10,
    });
    for (const type of [
      'treasury-withdrawal',
      'parameter-change',
      'hard-fork',
      'committee-update',
      'new-constitution',
      'no-confidence',
      'info',
    ])
      expect(governanceActionsQuerySchema.parse({ type }).type).toBe(type);
    for (const status of [
      'voting',
      'ratified',
      'enacted',
      'expired',
      'dropped',
    ])
      expect(governanceActionsQuerySchema.parse({ status }).status).toBe(
        status,
      );
    for (const sort of ['newest', 'oldest', 'ending', 'withdrawal'])
      expect(governanceActionsQuerySchema.parse({ sort }).sort).toBe(sort);
    expect(
      governanceActionsQuerySchema.parse({
        page: '2',
        pageSize: '100',
        q: 'a',
      }),
    ).toMatchObject({ page: 2, pageSize: 100, q: 'a' });
  });
  it.each([
    { type: 'treasury_withdrawals' },
    { status: 'active' },
    { sort: 'desc' },
    { page: '0' },
    { page: '1.2' },
    { pageSize: '101' },
    { pageSize: '-1' },
    { page: ['1', '2'] },
    { q: ['a', 'b'] },
    { type: ['info', 'hard-fork'] },
    { q: 'a'.repeat(513) },
    { page: '9007199254740991', pageSize: '100' },
  ])('rejects invalid values and unsafe offsets: %j', (input) => {
    expect(governanceActionsQuerySchema.safeParse(input).success).toBe(false);
  });
});
