import { describe, it, expect } from 'vitest';
import catalogue from './data/catalogue.json';
import { catalogueSchema } from './funding-groups.schema';

const source = {
  url: 'https://pragma.io/',
  readAt: '2026-11-21',
  note: 'Reviewed source',
};
const unresolved = {
  status: 'unresolved',
  reason: 'Evidence review outstanding',
};
const upgrade = () => ({
  groups: catalogue.groups.map((g) => ({
    ...g,
    officialUrl: 'https://example.org/',
    identitySource: source,
    aliases: [],
    relationships: [],
    fundingModelReason: null,
    fundingRoles: { recipient: unresolved, administrator: unresolved },
  })),
  cycles: structuredClone(catalogue.cycles),
});

describe('directory identity contract #525', () => {
  it('requires per-entry identity provenance and independent role facts', () => {
    expect(catalogueSchema.safeParse(catalogue).success).toBe(false);
    expect(catalogueSchema.safeParse(upgrade()).success).toBe(true);
    for (const role of ['recipient', 'administrator'] as const) {
      for (const status of ['confirmed', 'none']) {
        const data = upgrade();
        Object.assign(data.groups[0].fundingRoles, {
          [role]: { status, evidence: [] },
        });
        expect(catalogueSchema.safeParse(data).success).toBe(false);
        Object.assign(data.groups[0].fundingRoles, {
          [role]: { status, evidence: [source] },
        });
        expect(catalogueSchema.safeParse(data).success).toBe(true);
      }
    }
  });
  it('rejects unknown relationship targets and unsourced relationships', () => {
    for (const relationship of [
      { type: 'project-of', groupSlug: 'missing', url: source.url, source },
      { type: 'project-of', groupSlug: 'amaru', url: source.url },
    ]) {
      const data = upgrade();
      Object.assign(data.groups[0], { relationships: [relationship] });
      expect(catalogueSchema.safeParse(data).success).toBe(false);
    }
  });
  it('refuses cycles, figures and decision mechanisms for a no-process group', () => {
    const data = upgrade();
    const group = data.groups[0];
    Object.assign(group, {
      fundingModel: 'not-applicable',
      fundingModelReason: 'No own process',
      mechanism: null,
      filters: [],
      reportedFigures: [],
    });
    expect(catalogueSchema.safeParse(data).success).toBe(false);
    data.cycles = [];
    expect(catalogueSchema.safeParse(data).success).toBe(true);
    for (const mutation of [
      { fundingModelReason: null },
      { reportedFigures: [catalogue.groups[2].reportedFigures[0]] },
      { mechanism: catalogue.groups[0].mechanism },
    ]) {
      expect(
        catalogueSchema.safeParse({
          ...data,
          groups: [{ ...group, ...mutation }, ...data.groups.slice(1)],
        }).success,
      ).toBe(false);
    }
  });
  it('rejects design samples anywhere in a publishable catalogue', () => {
    for (const mutation of [
      { slug: 'txpipe' },
      {
        reportedFigures: [
          {
            ...catalogue.groups[2].reportedFigures[0],
            sourceName: 'TxPipe grant',
          },
        ],
      },
      { name: 'TxPipe' },
      { aliases: ['TXPIPE'] },
      {
        reportedFigures: [
          { ...catalogue.groups[2].reportedFigures[0], value: 'DEMO-AWARD-01' },
        ],
      },
    ]) {
      const data = upgrade();
      Object.assign(data.groups[1], mutation);
      expect(catalogueSchema.safeParse(data).success).toBe(false);
    }
  });
});
