import { expect, test } from 'vitest';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import {
  filterMboGroups,
  mboFundingRole,
  mboGroupsSchema,
} from '@/lib/mboGroups';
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

test('reads the counted directory envelope and preserves display facts', () => {
  const entry = {
    ...fixture[0],
    logo: null,
    fundingSummary: {
      state: 'unavailable',
      model: 'per-proposal',
      label: 'Current cycle unavailable',
      reason: 'Dates not confirmed.',
      historical: null,
    },
    relationships: [],
    identitySource: {
      url: 'https://intersectmbo.org/',
      readAt: '2026-12-02',
      note: 'Official identity',
    },
  };
  const parsed = mboGroupsSchema.parse({
    total: 1,
    count: 1,
    entries: [entry],
  });
  expect(parsed[0]).toMatchObject({
    fundingSummary: entry.fundingSummary,
    identitySource: entry.identitySource,
  });
});

test('validates model-specific cycle cards and rejects inconsistent envelopes', async () => {
  const { closed, lump } = await import('../fixtures/cycleSummary');
  for (const summary of [closed, lump]) {
    const entry = {
      ...fixture[0],
      fundingSummary: {
        state: 'available',
        model: summary.kind === 'lump-sum' ? 'lump-sum' : 'per-proposal',
        current: {
          ...summary,
          scope: 'Current',
          cycle: { slug: 'test-cycle', label: 'Test cycle', state: 'open' },
        },
      },
    };
    expect(
      mboGroupsSchema.safeParse({ total: 1, count: 1, entries: [entry] })
        .success,
    ).toBe(true);
    expect(
      mboGroupsSchema.safeParse({ total: 1, count: 2, entries: [entry] })
        .success,
    ).toBe(false);
    entry.fundingSummary.current.cards = {} as typeof summary.cards;
    expect(mboGroupsSchema.safeParse([entry]).success).toBe(false);
  }
});

test.each([
  ['confirmed', 'confirmed', 'both'],
  ['confirmed', 'none', 'recipient'],
  ['unresolved', 'confirmed', 'administrator'],
  ['none', 'none', 'none'],
  ['none', 'unresolved', 'unverified'],
] as const)(
  'recipient %s and administrator %s read as one %s funding role',
  (recipient, administrator, expected) => {
    expect(
      mboFundingRole({
        fundingRoles: {
          recipient: { status: recipient },
          administrator: { status: administrator },
        },
      }),
    ).toBe(expected);
  },
);
