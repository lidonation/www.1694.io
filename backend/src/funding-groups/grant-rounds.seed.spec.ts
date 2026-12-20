import { describe, expect, it } from 'vitest';
import seed from './data/intersect-grant-rounds-2026-12-20.json';
import { grantRoundSeedSchema } from './grant-rounds';

const parsed = grantRoundSeedSchema.parse(seed);
const rowsOf = (slug: string) =>
  parsed.cycles.find((c) => c.slug === slug)?.proposalList?.rows ?? [];
const ada = (slug: string) =>
  rowsOf(slug).reduce(
    (sum, r) => sum + ('value' in r.awarded ? r.awarded.value : 0),
    0,
  );

describe('intersect grant-round seed', () => {
  it('declares only grant rounds without chain or poll data', () => {
    expect(parsed.cycles.map((c) => c.slug).sort()).toEqual([
      'civics-cip149-2025',
      'intersect-grants-2024',
      'osc-posm-2025',
      'product-research-2026',
    ]);
    for (const c of parsed.cycles) {
      expect(c.round).toBe('grant');
      expect(c.groupSlug).toBe('intersect');
      expect(c.upstream).toBeUndefined();
      expect(c.actions).toEqual([]);
      expect(c.mandateActionId ?? null).toBeNull();
      expect(c.proposalList?.rows.every((r) => r.kind === 'grant')).toBe(true);
    }
  });

  it('matches the register totals', () => {
    expect(rowsOf('intersect-grants-2024')).toHaveLength(75);
    expect(ada('intersect-grants-2024')).toBe(3_701_361);
    expect(rowsOf('product-research-2026')).toHaveLength(8);
    expect(ada('product-research-2026')).toBe(382_400);
  });

  it('never stores a missing amount as zero', () => {
    for (const c of parsed.cycles)
      for (const r of c.proposalList?.rows ?? [])
        if ('value' in r.awarded) expect(r.awarded.value).toBeGreaterThan(0);
  });

  it('keeps design-sample guards and safe links', () => {
    const text = JSON.stringify(parsed.cycles);
    expect(text).not.toMatch(/tx[\s-]*pipe/i);
    const links = [
      ...text.matchAll(/"(?:url|page|closeOutReport|proposal)":"([^"]+)"/g),
    ]
      .map((m) => m[1])
      .concat(
        parsed.cycles.flatMap((c) =>
          (c.proposalList?.rows ?? []).flatMap((r) =>
            (r.grant?.milestones ?? []).flatMap((m) => m.evidence),
          ),
        ),
      );
    expect(links.length).toBeGreaterThan(100);
    for (const link of links) expect(link).toMatch(/^https?:\/\//);
  });

  it('links only to known grants and rounds, once per proposal', () => {
    const ids = new Set(
      parsed.cycles.flatMap((c) =>
        (c.proposalList?.rows ?? []).map((r) => r.id),
      ),
    );
    const rounds = new Set(parsed.cycles.map((c) => c.slug));
    const proposals = parsed.links.map((l) => l.proposalId);
    expect(new Set(proposals).size).toBe(proposals.length);
    for (const link of parsed.links) {
      expect(link.evidence.length).toBeGreaterThan(0);
      expect(link.rounds.length + link.grants.length).toBeGreaterThan(0);
      for (const r of link.rounds) expect(rounds.has(r)).toBe(true);
      for (const g of link.grants) expect(ids.has(g)).toBe(true);
    }
  });
});
