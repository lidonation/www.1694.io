import { expect, test } from 'vitest';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { filterMboGroups, mboGroupsSchema } from '@/lib/mboGroups';
const groups = mboGroupsSchema.parse(fixture);
test('directory retains no-process identities, combines filters with AND, and does not infer recipient funding', () => {
  expect(groups.find((group) => group.slug === 'pragma')?.cycles).toEqual([]);
  expect(
    filterMboGroups(groups, { q: 'prag', kind: 'mbo' }).map(
      (group) => group.slug,
    ),
  ).toEqual(['pragma']);
  expect(filterMboGroups(groups, { q: 'prag', kind: 'dao' })).toEqual([]);
  expect(filterMboGroups(groups, { q: '', role: 'recipient' })).toEqual([]);
  expect(
    filterMboGroups(groups, { q: '', role: 'administrator', kind: 'mbo' }).map(
      (group) => group.slug,
    ),
  ).toEqual(['intersect']);
  const both = {
    ...groups[0],
    aliases: ['Example alias'],
    fundingRoles: {
      recipient: { status: 'confirmed' as const },
      administrator: { status: 'confirmed' as const },
    },
  };
  expect(
    filterMboGroups([both], { q: 'EXAMPLE ALIAS', role: 'both' }),
  ).toHaveLength(1);
});
test('catalogue validation fails closed for duplicate identities and unsafe slugs', () => {
  expect(mboGroupsSchema.safeParse([groups[0], groups[0]]).success).toBe(false);
  expect(
    mboGroupsSchema.safeParse([{ ...groups[0], slug: '../escape' }]).success,
  ).toBe(false);
});
