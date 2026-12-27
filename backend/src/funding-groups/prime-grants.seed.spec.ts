import { describe, expect, it } from 'vitest';
import english from '../../../frontend/messages/en.json';
import previousCatalogue from '../entity-registry/data/public-record-2026-12-21-v3.json';
import grantees from '../entity-registry/data/prime-grantees-2026-12-27.json';
import { validateEntityCatalogue } from '../entity-registry/entity-registry.seed';
import seed from './data/alphagrowth-prime-grants-2026-12-27.json';
import { grantRoundSeedSchema } from './grant-rounds';
import { PRIME_GROUP_COPY } from './prime-group-record';

const parsed = grantRoundSeedSchema.parse(seed);
const [cycle] = parsed.cycles;
const rows = cycle.proposalList.rows;
const approved = rows.filter((r) => r.grant.status.state !== 'closed');
const catalogue = validateEntityCatalogue(grantees);

describe('Cardano PRIME grant seed', () => {
  it('declares one AlphaGrowth grant round', () => {
    expect(parsed.cycles).toHaveLength(1);
    expect(cycle).toMatchObject({ groupSlug: 'alphagrowth', round: 'grant' });
    const steps = new Set(cycle.steps.map((s) => s.key));
    for (const r of rows)
      for (const step of r.reachedSteps) expect(steps.has(step)).toBe(true);
  });

  it('matches the quarterly report: 25 grants, 23 teams, 15 teams building', () => {
    const teams = (list: typeof rows) =>
      new Set(list.map((r) => r.grant.grantee)).size;
    expect(approved).toHaveLength(25);
    expect(teams(approved)).toBe(23);
    expect(
      teams(approved.filter((r) => r.grant.status.state === 'in-progress')),
    ).toBe(15);
    const waves = [1, 2, 3, 4, 5].map(
      (w) => approved.filter((r) => r.grant.cohort === `Wave ${w}`).length,
    );
    expect(waves).toEqual([6, 4, 10, 4, 1]);
  });

  it('publishes programme totals and no invented amount per grant', () => {
    expect(cycle.reportedFigures.map((f) => f.value)).toEqual(
      expect.arrayContaining(['$5,255,000', '$1,446,167']),
    );
    for (const r of rows)
      for (const f of [r.requested, r.awarded, r.paid])
        expect(f.availability).toBe('not published');
  });

  it('gives every delivered milestone evidence, and every link HTTP(S)', () => {
    for (const r of rows)
      for (const m of r.grant.milestones)
        if (m.state === 'delivered') expect(m.evidence).not.toEqual([]);
    for (const [, url] of JSON.stringify(seed).matchAll(/"url":"([^"]+)"/g))
      expect(url).toMatch(/^https:\/\//);
  });

  it('ties every grant to exactly one entity, keeping existing identities', () => {
    const ties = catalogue.entities.flatMap((e) => e.proposals);
    expect(ties.map((t) => t.proposalId).sort()).toEqual(
      rows.map((r) => r.id).sort(),
    );
    expect(ties.every((t) => t.proposalSource === parsed.group)).toBe(true);
    const live = new Map(previousCatalogue.entities.map((e) => [e.slug, e]));
    const known = catalogue.entities.filter((e) => live.has(e.slug));
    expect(known).toHaveLength(8);
    for (const e of known)
      expect(live.get(e.slug)).toMatchObject({ id: e.id, kind: e.kind });
    for (const e of catalogue.entities)
      expect(e.details.some((d) => d.field === 'website')).toBe(true);
  });

  it('keeps the migrated group copy equal to the translated English copy', () => {
    const copy = english.proposalGroups.alphagrowth;
    expect(PRIME_GROUP_COPY.map(([, , after]) => after)).toEqual([
      copy.description,
      copy.decisionHow,
      copy.decisionPassed,
    ]);
  });
});
