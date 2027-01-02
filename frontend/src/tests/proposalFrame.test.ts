import { expect, test } from 'vitest';
import {
  changeProposalScope,
  correctedProposalAddress,
  dropsSort,
  proposalQuery,
  resolveProposalScope,
} from '@/lib/proposalScope';
import fixture from '../../cypress/fixtures/cycle-proposal-list.json';
const poll = { kind: 'drep-poll' };
const committee = { kind: 'committee' };

test('group change explicitly selects default, drops scoped filters and resets page, preserving shared state', () => {
  const address =
    'group=old&cycle=old&page=4&categories=x&committees=y&search=a&sort=pollYesShare&order=asc&onchain=linked';
  const next = new URLSearchParams(
    changeProposalScope(address, 'group', 'new', {
      defaultCycle: 'round-2',
      mechanism: poll,
    }),
  );
  expect(Object.fromEntries(next)).toEqual({
    group: 'new',
    cycle: 'round-2',
    search: 'a',
    sort: 'pollYesShare',
    order: 'asc',
    onchain: 'linked',
  });
});
test('cycle change preserves every other state except page', () => {
  expect(
    changeProposalScope(
      'group=g&cycle=a&page=3&categories=x&search=s',
      'cycle',
      'b',
    ),
  ).toBe('group=g&cycle=b&categories=x&search=s');
});
test('correction changes scope and drops only named unsupported filters, idempotently', () => {
  const result = { ...fixture, droppedFilters: ['categories'] };
  const next = correctedProposalAddress(
    'group=nope&cycle=nope&categories=x&search=s',
    result,
  );
  expect(next).toBe('group=intersect&cycle=2025-cardano-budget&search=s');
  expect(correctedProposalAddress(next, result)).toBe(next);
});

test('poll-only sorts are explicitly removed for non-poll groups rather than producing a rejected API request', () => {
  expect(
    new URLSearchParams(
      changeProposalScope('sort=pollYesShare&order=asc', 'group', 'new', {
        defaultCycle: 'round-1',
        mechanism: committee,
      }),
    ).has('sort'),
  ).toBe(false);
  expect(
    new URLSearchParams(
      changeProposalScope('sort=budget&order=asc', 'group', 'new', {
        defaultCycle: 'round-1',
        mechanism: committee,
      }),
    ).get('sort'),
  ).toBe('budget');
});

test('poll-sort compatibility follows the target group and the last-value query reader', () => {
  expect(dropsSort('pollResponses', { mechanism: committee })).toBe(true);
  expect(dropsSort('pollResponses', { mechanism: poll })).toBe(false);
  expect(dropsSort('budget', { mechanism: committee })).toBe(false);
  expect(dropsSort('pollYesShare', undefined)).toBe(true);
  expect(
    proposalQuery({ group: ['old', 'new'], search: '', page: undefined }),
  ).toBe('group=new&search=');
});

test('payments from before governance keep only the search and the sorts that apply to them', () => {
  const record = {
    defaultCycle: '2024',
    mechanism: { kind: 'genesis-keys' },
  };
  const moved = (address: string) =>
    changeProposalScope(address, 'group', 'mir-withdrawals', record);
  expect(moved('search=a&onchain=linked&sort=conversationRate')).toBe(
    'search=a&group=mir-withdrawals&cycle=2024',
  );
  expect(moved('sort=budget&order=asc')).toBe(
    'sort=budget&order=asc&group=mir-withdrawals&cycle=2024',
  );
});

test('summary scope mirrors the list API: unknown groups fall back to the default group and its default cycle', () => {
  const groups = [
    {
      slug: 'intersect',
      defaultCycle: '2025',
      cycles: [{ slug: '2025' }, { slug: '2024' }],
    },
    { slug: 'amaru', defaultCycle: null, cycles: [] },
  ];
  const scope = (query: { group?: string; cycle?: string }) => {
    const { group, cycles } = resolveProposalScope(groups, query);
    return [group?.slug, ...cycles.map((cycle) => cycle.slug)];
  };
  expect(scope({})).toEqual(['intersect', '2025']);
  expect(scope({ group: 'intersect', cycle: '2024' })).toEqual([
    'intersect',
    '2024',
  ]);
  expect(scope({ group: 'intersect', cycle: 'missing' })).toEqual([
    'intersect',
    '2025',
  ]);
  expect(scope({ group: 'retired', cycle: '2024' })).toEqual([
    'intersect',
    '2025',
  ]);
  expect(scope({ cycle: '2024,missing,2025,2024' })).toEqual([
    'intersect',
    '2024',
    '2025',
  ]);
  expect(scope({ group: 'amaru' })).toEqual(['amaru']);
  expect(resolveProposalScope(undefined, {})).toEqual({
    group: undefined,
    cycles: [],
  });
});
