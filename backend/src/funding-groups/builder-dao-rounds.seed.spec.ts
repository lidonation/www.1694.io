import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import members from '../entity-registry/data/builder-dao-members-2026-12-28.json';
import prime from '../entity-registry/data/prime-grantees-2026-12-27.json';
import v3 from '../entity-registry/data/public-record-2026-12-21-v3.json';
import { validateEntityCatalogue } from '../entity-registry/entity-registry.seed';
import figures from './data/cycle-figures-2026-11-19.json';
import seed from './data/builder-dao-rounds-2026-12-28.json';
import { memberRoundSeedSchema } from './member-rounds';

const { cycles, group } = memberRoundSeedSchema.parse(seed);
const [one, two] = cycles.map((c) => c.proposalList.rows);
const rows = [...one, ...two];
const total = (list: typeof one) =>
  list.reduce(
    (sum, r) => sum + ('value' in r.awarded ? r.awarded.value : 0),
    0,
  );
const net = (r: (typeof one)[number]) =>
  r.memberRequest.votes.yes - r.memberRequest.votes.no;

describe('Cardano Builder DAO round seed', () => {
  it('lists every request of both rounds, and the payouts add up to the chain totals', () => {
    expect(group).toBe('cardano-builder-dao');
    expect(cycles.map((c) => c.slug)).toEqual(['round-1', 'round-2']);
    expect([one.length, two.length]).toEqual([27, 29]);
    const paid = [one, two].map((r) => r.filter((x) => x.kind === 'award'));
    expect(paid.map((r) => r.length)).toEqual([20, 14]);
    for (const [i, slug] of (['round-1', 'round-2'] as const).entries()) {
      const { lump } = figures[`cardano-builder-dao/${slug}`];
      expect(`${total(paid[i])}000000`).toBe(lump.distributed);
      expect(paid[i].length).toBe(lump.awards);
    }
  });

  it('pays each request its dollars at the round price, to one address per award', () => {
    for (const r of rows.filter((x) => x.kind === 'award')) {
      const { usd, payoutPriceUsd } = r.memberRequest;
      const { value } = r.awarded as { value: number };
      expect(Math.abs(value - usd / payoutPriceUsd)).toBeLessThan(1);
    }
    for (const list of [one, two]) {
      const addresses = list.flatMap((r) => r.recipientAddress ?? []);
      expect(new Set(addresses).size).toBe(addresses.length);
    }
  });

  it('keeps unpaid requests at zero ada, without a recipient', () => {
    for (const r of rows.filter((x) => x.kind === 'proposal')) {
      expect(r.awarded).toMatchObject({ value: 0 });
      expect(r.recipientAddress).toBeNull();
      expect(r.distributionTransaction).toBeNull();
    }
  });

  it('follows the DAO rule in round 2: most net yes votes first, only in full', () => {
    const outcome = (o: string) =>
      two.filter((r) => r.memberRequest.outcome === o);
    const lowestPaid = Math.min(...outcome('paid').map(net));
    for (const r of outcome('no-funds-left')) {
      expect(net(r)).toBeGreaterThan(0);
      expect(net(r)).toBeLessThan(lowestPaid);
    }
    for (const r of outcome('not-passed'))
      expect(net(r)).toBeLessThanOrEqual(0);
  });

  it('ties each request to exactly one entity, and keeps existing identities', () => {
    const { entities } = validateEntityCatalogue(members);
    const ties = entities.flatMap((e) => e.proposals.map((p) => p.proposalId));
    expect(new Set(ties).size).toBe(ties.length);
    expect(rows.map((r) => r.id).filter((id) => !ties.includes(id))).toEqual(
      [],
    );
    expect(ties.every((id) => rows.some((r) => r.id === id))).toBe(true);
    const known = new Map(
      [...v3.entities, ...prime.entities].map((e) => [e.id, e]),
    );
    for (const e of entities) {
      const before = known.get(e.id);
      if (before) expect([e.slug, e.kind]).toEqual([before.slug, before.kind]);
      const logo = e.details.find((d) => d.field === 'logo');
      expect(Boolean(logo), e.slug).toBe(!before);
      if (logo)
        expect(
          existsSync(
            join(
              __dirname,
              '../../../frontend/public',
              (logo.value as { light: string }).light,
            ),
          ),
          e.slug,
        ).toBe(true);
    }
  });

  it('dates funded requests by their payout and quotes the amount the payout vote named', () => {
    for (const r of rows.filter((x) => x.kind === 'award')) {
      expect(r.updatedAt, r.id).toBeTruthy();
      expect(r.reportedFigures?.awarded, r.id).toBeTruthy();
    }
  });
});
