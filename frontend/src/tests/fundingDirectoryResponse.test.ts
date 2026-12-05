import { describe, expect, test } from 'vitest';
import catalogue from '../../../backend/src/funding-groups/data/catalogue-v2.json';
import { proposalFundingGroupsSchema } from '@/lib/fundingGroups';

const entries = catalogue.groups.map((group) => {
  const cycles = catalogue.cycles
    .filter((cycle) => cycle.groupSlug === group.slug)
    .map((cycle) => ({ ...cycle, hasRecords: cycle.actions.length > 0 }));
  return { ...group, cycles, defaultCycle: cycles.at(-1)?.slug ?? null };
});
describe('counted funding directory compatibility #526', () => {
  test.each([
    entries,
    { total: entries.length, count: entries.length, entries },
  ])(
    'proposal menus retain processes and cycle defaults, excluding PRAGMA',
    (input) => {
      const parsed = proposalFundingGroupsSchema.parse(input);
      expect(parsed.map((group) => group.slug)).toEqual([
        'intersect',
        'amaru',
        'cardano-builder-dao',
        'alphagrowth',
      ]);
      expect(parsed[0].defaultCycle).toBe('cardano-budget-2026');
      expect(parsed[0].cycles).toHaveLength(2);
    },
  );
  test('keeps the proposals menu in catalogue order for the alphabetical directory', () => {
    const alphabetical = entries.toSorted((a, b) =>
      a.name.localeCompare(b.name),
    );
    expect(
      proposalFundingGroupsSchema
        .parse({ total: 5, count: 5, entries: alphabetical })
        .map((group) => group.slug),
    ).toEqual(['intersect', 'amaru', 'cardano-builder-dao', 'alphagrowth']);
  });
  test.each([
    {},
    { total: 5, count: 5 },
    { total: 5, count: 1, entries: [{}] },
    { total: -1, count: 0, entries: [] },
    { total: 5, count: '5', entries },
  ])('rejects malformed or unvalidated envelope entries', (input) => {
    expect(proposalFundingGroupsSchema.safeParse(input).success).toBe(false);
  });
});
