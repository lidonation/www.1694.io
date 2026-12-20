import { describe, expect, it } from 'vitest';
import catalogue from './data/catalogue-v3.json';
import seed from './data/intersect-grant-rounds-2026-12-20.json';
import { validateCatalogue } from './funding-groups.seed';
import {
  defaultCycleOf,
  grantRoundSeedSchema,
  trackRecord,
  type GrantRoundLink,
} from './grant-rounds';

const parsed = grantRoundSeedSchema.parse(seed);
const rounds = parsed.cycles.map((c) => ({
  slug: c.slug,
  label: c.label,
  rows: c.proposalList?.rows ?? [],
}));
const link = (overrides: Partial<GrantRoundLink>): GrantRoundLink => ({
  proposalId: 'p1',
  basis: 'committee',
  rounds: [],
  grants: [],
  evidence: 'Reviewed.',
  recordedOn: '2026-12-20',
  ...overrides,
});

describe('grant rounds in the catalogue', () => {
  it('passes whole-catalogue validation alongside the Intersect group', () => {
    const group = catalogue.groups.filter((g) => g.slug === 'intersect');
    expect(() =>
      validateCatalogue({ groups: group, cycles: parsed.cycles }),
    ).not.toThrow();
  });

  it('keeps a budget vote as the default cycle over a later grant round', () => {
    expect(
      defaultCycleOf([
        { slug: 'cardano-budget-2026', hasRecords: true },
        { slug: 'product-research-2026', hasRecords: true, round: 'grant' },
      ]),
    ).toBe('cardano-budget-2026');
  });

  it('falls back to a grant round when no budget vote has records', () => {
    expect(
      defaultCycleOf([
        { slug: 'cardano-budget-2026', hasRecords: false },
        { slug: 'product-research-2026', hasRecords: true, round: 'grant' },
      ]),
    ).toBe('product-research-2026');
    expect(defaultCycleOf([])).toBeNull();
  });
});

describe('track record', () => {
  it('summarises a committee round', () => {
    const record = trackRecord(
      'intersect',
      link({ rounds: ['product-research-2026'] }),
      rounds,
    );
    expect(record.grants).toBe(8);
    expect(record.awarded).toEqual({
      availability: 'measured',
      value: 382_400,
    });
    expect(record.unpublishedAmounts).toBe(0);
    expect(record.rounds).toEqual([
      {
        group: 'intersect',
        cycle: 'product-research-2026',
        label: '2026 Product Committee research grants',
      },
    ]);
    expect(record.milestones.total).toBeGreaterThanOrEqual(
      record.milestones.delivered,
    );
  });

  it('counts unpublished amounts instead of adding zero', () => {
    const record = trackRecord(
      'intersect',
      link({ rounds: ['osc-posm-2025'] }),
      rounds,
    );
    expect(record.grants).toBe(33);
    expect(record.awarded).toEqual({ availability: 'not published' });
    expect(record.unpublishedAmounts).toBe(33);
  });

  it('names individual grants for a grantee link', () => {
    const mlabs = parsed.links.find((l) => l.basis === 'grantee');
    const record = trackRecord('intersect', mlabs, rounds);
    expect(record.items.map((i) => i.grantee)).toEqual(
      Array(mlabs.grants.length).fill('MLabs'),
    );
    expect(record.awarded).toEqual({
      availability: 'measured',
      value: 176_000,
    });
  });
});
