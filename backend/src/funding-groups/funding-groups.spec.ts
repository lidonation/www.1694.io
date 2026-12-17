import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { catalogueSchema, cycleSchema } from './funding-groups.schema';
import catalogue from './data/catalogue-v2.json';
import deferred from './data/deferred-cycles.json';
import { FundingGroupsService } from './funding-groups.service';
import { validateCatalogue } from './funding-groups.seed';

describe('catalogue upstream links', () => {
  const cycle = catalogue.cycles[0];
  it.each([{ moduleVoteSlug: 'budget-2026' }, { ballotId: 'legacy-id' }])(
    'retains a valid source declaration %o',
    (upstream) => {
      expect(
        validateCatalogue({ ...catalogue, cycles: [{ ...cycle, upstream }] })
          .cycles[0],
      ).toMatchObject({ upstream });
    },
  );
  it('rejects an empty source or a source on a non-DRep-poll group', () => {
    expect(() =>
      validateCatalogue({ ...catalogue, cycles: [{ ...cycle, upstream: {} }] }),
    ).toThrow(/at least one/i);
    expect(() =>
      validateCatalogue({
        ...catalogue,
        cycles: [
          { ...cycle, groupSlug: 'amaru', upstream: { ballotId: 'ballot' } },
        ],
      }),
    ).toThrow(/drep-poll/);
  });
});

describe('reviewed funding catalogue', () => {
  it('validates five agreed identities and keeps the previous research names out', () => {
    const parsed = catalogueSchema.parse(catalogue);
    expect(parsed.groups.map((g) => g.slug)).toEqual([
      'intersect',
      'amaru',
      'cardano-builder-dao',
      'alphagrowth',
      'pragma',
    ]);
    const amaru = parsed.groups[1];
    expect(amaru).toMatchObject({
      name: 'Amaru',
      kind: 'Group',
      kindLabel: 'Open-source project',
      relatedOrganisation: {
        name: 'PRAGMA',
        relation: 'A project of',
        url: 'https://pragma.io/',
      },
    });
    expect(amaru.description).toContain('Amaru maintainer committee');
  });
  it('keeps cycle-specific steps and poll thresholds', () => {
    const [a, b] = catalogue.cycles;
    expect([a.steps.length, b.steps.length]).toEqual([10, 8]);
    expect(a.pollThreshold).toMatchObject({ percent: 50, comparison: 'gt' });
    expect(b.pollThreshold).toMatchObject({ percent: 67, comparison: 'gte' });
    expect(a).toMatchObject({ startDate: '2025-04-01', endDate: '2025-05-05' });
  });
  it('rejects every unset date with the cycle name, including deferred source records', () => {
    for (const c of [...catalogue.cycles, ...deferred])
      for (const key of ['startDate', 'endDate']) {
        expect(() =>
          validateCatalogue({
            groups: catalogue.groups,
            cycles: [{ ...c, [key]: null }],
          }),
        ).toThrow(new RegExp(`${c.slug}.*${key}`));
      }
    for (const c of deferred)
      expect(cycleSchema.safeParse(c).success).toBe(false);
  });
  it('rejects invalid days, reversed ranges, duplicate identities and missing provenance', () => {
    for (const startDate of ['2025-02-30', '2026-01-01'])
      expect(
        cycleSchema.safeParse({ ...catalogue.cycles[0], startDate }).success,
      ).toBe(false);
    expect(
      catalogueSchema.safeParse({
        ...catalogue,
        groups: [...catalogue.groups, catalogue.groups[0]],
      }).success,
    ).toBe(false);
    const cycle = {
      ...catalogue.cycles[0],
      evidence: [
        { path: '*', mark: 'verified', sources: ['missing'], note: 'invalid' },
      ],
    };
    expect(
      catalogueSchema.safeParse({ ...catalogue, cycles: [cycle] }).success,
    ).toBe(false);
  });
  it('rejects unknown action sources and unsafe asset paths', () => {
    const c = {
      ...catalogue.cycles[0],
      actions: [{ ...catalogue.cycles[0].actions[0], source: 'missing' }],
    };
    expect(
      catalogueSchema.safeParse({ ...catalogue, cycles: [c] }).success,
    ).toBe(false);
    const group = {
      ...catalogue.groups[0],
      logo: { ...catalogue.groups[0].logo, light: 'javascript:alert(1)' },
    };
    expect(
      catalogueSchema.safeParse({
        ...catalogue,
        groups: [group, ...catalogue.groups.slice(1)],
      }).success,
    ).toBe(false);
  });
  it('keeps reported text verbatim, separate from chain data', () => {
    const figures = catalogue.groups[2].reportedFigures;
    expect(
      figures.some((f) => f.value === '11.1 M ADA across 34 proposals'),
    ).toBe(true);
    expect(
      figures.every(
        (f) => f.mark === 'reported' && f.sourceName && f.url && f.readAt,
      ),
    ).toBe(true);
    expect(catalogue.groups.slice(1).every((g) => g.filters.length === 0)).toBe(
      true,
    );
    expect(catalogue.groups[0].filters.map((f) => f.key)).toEqual([
      'categories',
      'committees',
    ]);
  });
});

describe('funding group route service', () => {
  it('distinguishes unknown groups from unknown or cross-group cycles', async () => {
    const db = {
      query: async (sql: string) =>
        sql.includes('funding_groups') ? [{ record: catalogue.groups[0] }] : [],
    };
    const service = new FundingGroupsService(db as never);
    await expect(
      service.findCycle('intersect', 'round-1'),
    ).rejects.toMatchObject({
      response: { code: 'unknown_cycle', group: 'intersect', cycle: 'round-1' },
    });
    const absent = new FundingGroupsService({ query: async () => [] } as never);
    await expect(absent.findCycle('pragma', 'anything')).rejects.toMatchObject({
      response: { code: 'unknown_group', group: 'pragma' },
    });
  });
});
