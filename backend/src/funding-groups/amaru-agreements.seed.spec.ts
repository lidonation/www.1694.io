import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import contributors from '../entity-registry/data/amaru-contributors-2026-12-28.json';
import logos from '../entity-registry/data/amaru-logos-2026-12-28.json';
import members from '../entity-registry/data/builder-dao-members-2026-12-28.json';
import v3 from '../entity-registry/data/public-record-2026-12-21-v3.json';
import { validateEntityCatalogue } from '../entity-registry/entity-registry.seed';
import { agreementPaid } from '../actions-proposals/agreement.contract';
import { proposalListRowSchema } from '../actions-proposals/proposal-list.contract';
import { agreementCycleSeedSchema } from './agreement-cycles';
import { validateCatalogue } from './funding-groups.seed';
import catalogue from './data/catalogue-v3.json';
import figures from './data/cycle-figures-2026-11-19.json';
import seed from './data/amaru-agreements-2026-12-28.json';

const { cycles, group } = agreementCycleSeedSchema.parse(seed);
const [y2025, y2026] = cycles.map((c) => c.proposalList.rows);
const rows = [...y2025, ...y2026];
const agreements = (list: typeof rows) =>
  list.flatMap((r) => (r.agreement ? [r.agreement] : []));
const paidIn = (list: typeof rows, currency: string) =>
  Math.round(
    agreements(list)
      .filter((a) => a.currency === currency)
      .reduce((sum, a) => sum + agreementPaid(a), 0) * 100,
  ) / 100;

describe('Amaru agreement seed', () => {
  it('opens each cycle with its withdrawal, then lists its agreements', () => {
    expect(group).toBe('amaru');
    expect(cycles.map((c) => c.slug)).toEqual([
      'amaru-treasury-withdrawal-2025',
      'amaru-treasury-withdrawal-2026',
    ]);
    expect([y2025.length, y2026.length]).toEqual([10, 14]);
    for (const [i, list] of [y2025, y2026].entries()) {
      expect(list.filter((r) => r.action)).toEqual([list[0]]);
      const { awarded } = figures[`amaru/${cycles[i].slug}`].closed;
      expect(list[0].awarded).toMatchObject({ value: Number(awarded) / 1e6 });
    }
  });

  it('passes the catalogue checks, and cites only sources its records use', () => {
    expect(() =>
      validateCatalogue({ groups: catalogue.groups, cycles }),
    ).not.toThrow();
    for (const c of cycles)
      expect(c.sources.map((s) => s.key).sort()).toEqual(
        [
          ...new Set([
            ...c.evidence.flatMap((e) => e.sources),
            ...c.actions.map((a) => a.source),
          ]),
        ].sort(),
      );
  });

  it('adds up to the payments read from the chain', () => {
    expect(paidIn(y2025, 'USDM')).toBe(372540.75);
    expect(paidIn(y2025, 'ADA')).toBe(88000);
    expect(paidIn(y2026, 'USDM')).toBe(1193578.45);
    expect(paidIn(y2026, 'ADA')).toBe(2010000);
  });

  it('counts a transaction once per agreement, and keeps milestones equal to the total', () => {
    for (const a of agreements(rows)) {
      const ids = a.payments.map((p) => p.transaction);
      expect(new Set(ids).size).toBe(ids.length);
      if (a.total !== null && a.milestones.length)
        expect(a.milestones.reduce((sum, m) => sum + m.amount, 0)).toBe(
          a.total,
        );
    }
  });

  it('refuses an agreement whose paid ada differs from its payments', () => {
    const ada = rows.find((r) => r.agreement?.currency === 'ADA');
    const usdm = rows.find((r) => r.agreement?.currency === 'USDM');
    expect(proposalListRowSchema.safeParse(ada).success).toBe(true);
    for (const bad of [
      { ...ada, paid: { ...ada.paid, value: 1 } },
      { ...usdm, paid: ada.paid },
      { ...ada, kind: 'proposal' },
    ])
      expect(proposalListRowSchema.safeParse(bad).success).toBe(false);
  });

  it('ties every row to an entity, except two the public record cannot confirm', () => {
    expect(() => validateEntityCatalogue(contributors)).not.toThrow();
    const tied = contributors.entities.flatMap((e) =>
      e.proposals.map((p) => p.proposalId),
    );
    expect(new Set(tied).size).toBe(tied.length);
    expect(
      rows.filter((r) => !tied.includes(r.id)).map((r) => r.vendor.value),
    ).toEqual(['Jacob Finkelman', 'Probst Partners']);
    const known = new Set(
      [...v3.entities, ...members.entities].map((e) => e.id),
    );
    expect(contributors.entities.filter((e) => !known.has(e.id))).toHaveLength(
      8,
    );
  });

  it('has a logo file for each approved contributor logo', () => {
    const { entities } = validateEntityCatalogue(logos);
    expect(entities.map((e) => e.id)).toEqual([
      'ent_antithesis',
      'ent_cyber_castellum',
      'ent_open_the_lead',
    ]);
    for (const e of entities) {
      const logo = e.details.find((d) => d.field === 'logo');
      const { light } = logo.value as { light: string };
      expect(
        existsSync(join(__dirname, '../../../frontend/public', light)),
        e.slug,
      ).toBe(true);
    }
  });
});
