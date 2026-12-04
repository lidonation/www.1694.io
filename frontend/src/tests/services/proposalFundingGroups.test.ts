import { test, expect } from 'vitest';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue-v2.json';
import { proposalFundingGroupsSchema } from '@/lib/fundingGroups';

test('budget selector reads the expanded directory without offering groups with no process', () => {
  const menu = catalogue.groups.map((g) => ({
    ...g,
    cycles: [],
    defaultCycle: null,
  }));
  const parsed = proposalFundingGroupsSchema.parse(menu);
  expect(parsed.map((g) => g.slug)).toEqual([
    'intersect',
    'amaru',
    'cardano-builder-dao',
    'alphagrowth',
  ]);
});

test('does not silently hide malformed no-process records', () => {
  const pragma = catalogue.groups.find((g) => g.slug === 'pragma')!;
  for (const mutation of [
    { fundingModelReason: '' },
    { cycles: [{ slug: 'borrowed' }] },
    { mechanism: catalogue.groups[0].mechanism },
  ])
    expect(
      proposalFundingGroupsSchema.safeParse([
        { ...pragma, cycles: [], defaultCycle: null, ...mutation },
      ]).success,
    ).toBe(false);
});
