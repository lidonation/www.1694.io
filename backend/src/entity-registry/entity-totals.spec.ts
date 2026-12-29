import { describe, expect, it } from 'vitest';
import { awardedTotals, awardItems, byAwarded } from './entity-totals';
import {
  addTokens,
  entityFunds,
  type FundsPart,
  type UsdmAgreement,
} from './entity-funds';
import type {
  AwardedTotals,
  AwardSource,
  EntityFunds,
} from './entity-funds.contract';

const none = { availability: 'not published' } as const;
const part = (lovelace: bigint | null, shared = false): FundsPart => {
  let awarded: FundsPart['awarded'] = none;
  if (shared)
    awarded = {
      availability: 'not attributable',
      reason: 'shared-between-entities',
    };
  else if (lovelace !== null)
    awarded = {
      availability: 'measured',
      lovelace,
      readAt: '2026-12-01',
      source: null,
      verified: true,
    };
  return { awarded, distributed: none, returned: none };
};
const agreement = (
  paid: number,
  total: number | null = null,
  shared = false,
): UsdmAgreement => ({
  shared,
  agreement: {
    total,
    payments: [
      {
        transaction: 'a'.repeat(64),
        paidOn: '2026-12-01',
        amount: paid,
        treasury: 't',
        note: 'n',
      },
    ],
    source: { name: 's', url: 'https://s.test', readAt: '2026-12-01' },
  },
});
const funding = (currency: 'ADA' | 'USD' | 'USDM', awarded: number) => ({
  currency,
  awarded,
  received: 0,
});

describe('awardedTotals', () => {
  it('adds the ada of every program and keeps each other currency apart', () => {
    const funds = entityFunds(
      [part(1_500_000n), part(2_000_000n)],
      [],
      [],
      undefined,
      [agreement(131250, 168750), agreement(48462, 40385), agreement(0.75)],
    );
    expect(
      awardedTotals(funds, {
        totals: [
          funding('USDM', 100.25),
          funding('USD', 184000),
          funding('ADA', 10),
        ],
        unpublished: false,
      }),
    ).toEqual({
      totals: [
        { ticker: 'ADA', amount: '13.5' },
        { ticker: 'USD', amount: '184000' },
        // The price of an agreement, or what it paid when that is more or no price is known.
        { ticker: 'USDM', amount: '217313' },
      ],
    });
  });
  it('names what the totals leave out, and still counts the rest', () => {
    const funds = entityFunds([part(null), part(0n, true), part(5_000_000n)]);
    expect(awardedTotals(funds, null)).toEqual({
      totals: [{ ticker: 'ADA', amount: '5' }],
      missing: ['unpublished', 'shared', 'catalyst'],
    });
    expect(
      awardedTotals(
        entityFunds([], [], [], undefined, [agreement(1, 1, true)]),
      ),
    ).toEqual({ totals: [], missing: ['shared'] });
  });
  it('names a Project Catalyst award without an amount, once', () => {
    const catalyst = { totals: [funding('ADA', 10)], unpublished: true };
    const totals = [{ ticker: 'ADA', amount: '10' }];
    expect(awardedTotals(entityFunds([]), catalyst)).toEqual({
      totals,
      missing: ['unpublished'],
    });
    expect(
      awardedTotals(entityFunds([part(null), part(0n, true)]), catalyst),
    ).toEqual({ totals, missing: ['unpublished', 'shared'] });
  });
  it("uses the entity's own figure for the awards nobody published", () => {
    const funds = entityFunds(
      [part(null), part(5_000_000n)],
      [
        {
          figure: 'awarded',
          amountLovelace: '9000000',
          recordedOn: '2026-12-01',
        },
      ],
    );
    expect(awardedTotals(funds)).toEqual({
      totals: [{ ticker: 'ADA', amount: '9' }],
    });
  });
  it('has no totals for a group, and empty ones for an entity with no award', () => {
    expect(
      awardedTotals({ kind: 'on group page', groups: ['g'] }),
    ).toBeUndefined();
    expect(awardedTotals(entityFunds([part(0n)]))).toEqual({ totals: [] });
    expect(awardedTotals(entityFunds([]))).toEqual({ totals: [] });
  });
});

describe('awardItems (#908)', () => {
  const action = (id: string) => ({ kind: 'action', id, title: null }) as const;
  const proposal = (id: string) =>
    ({ kind: 'proposal', id, title: `Title of ${id}` }) as const;
  const from = <T extends object>(item: T, source: AwardSource) => ({
    ...item,
    from: source,
  });
  const ada = (amount: string) => ({ ticker: 'ADA', amount });

  it('names every award behind the totals, the largest ada first, then what is left out', () => {
    const funds = entityFunds(
      [
        from(part(null), proposal('unpublished')),
        from(part(null, true), action('shared#0')),
        from(part(1_500_000n), proposal('small')),
        from(part(0n), action('expired#0')),
        from(part(2_000_000n), action('large#0')),
      ],
      [],
      [],
      undefined,
      [
        from(agreement(500), proposal('usdm')),
        from(agreement(700, null, true), proposal('shared-usdm')),
      ],
    );
    expect(
      awardItems(funds, { totals: [funding('USD', 9)], unpublished: true }),
    ).toEqual([
      { ...action('large#0'), amount: ada('2') },
      { ...proposal('small'), amount: ada('1.5') },
      { ...action('expired#0'), amount: ada('0') },
      { kind: 'catalyst', amount: { ticker: 'USD', amount: '9' } },
      { ...proposal('usdm'), amount: { ticker: 'USDM', amount: '500' } },
      { ...proposal('unpublished'), ticker: 'ADA', notCounted: 'unpublished' },
      { ...action('shared#0'), ticker: 'ADA', notCounted: 'shared' },
      { ...proposal('shared-usdm'), ticker: 'USDM', notCounted: 'shared' },
      { kind: 'catalyst', notCounted: 'unpublished' },
    ]);
  });

  it('adds up to the totals exactly, and names a part for every gap', () => {
    let seed = 908;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let run = 0; run < 200; run++) {
      const parts = Array.from({ length: Math.floor(next() * 7) }, (_, i) =>
        from(
          part(
            next() < 0.2 ? null : BigInt(Math.floor(next() * 1e14)),
            next() < 0.2,
          ),
          action(`${i}#0`),
        ),
      );
      const agreements = Array.from(
        { length: Math.floor(next() * 3) },
        (_, i) =>
          from(
            agreement(Math.floor(next() * 1e6), null, next() < 0.3),
            proposal(`usdm-${i}`),
          ),
      );
      const catalyst =
        next() < 0.2
          ? null
          : {
              totals: [funding('ADA', Math.floor(next() * 1e6))],
              unpublished: next() < 0.2,
            };
      const funds = entityFunds(parts, [], [], undefined, agreements);
      const { totals, missing = [] } = awardedTotals(funds, catalyst);
      const items = awardItems(funds, catalyst);
      const summed = addTokens(
        items.flatMap((item) => ('amount' in item ? [item.amount] : [])),
      ).filter(({ amount }) => amount !== '0');
      expect(summed).toEqual(
        [...totals].sort((a, b) => a.ticker.localeCompare(b.ticker)),
      );
      expect(
        new Set(
          items.flatMap((i) => ('notCounted' in i ? [i.notCounted] : [])),
        ),
      ).toEqual(new Set(missing));
    }
  });

  it('names the entity when its own figure stands in for the awards', () => {
    const funds = entityFunds(
      [from(part(null), action('a#0'))],
      [
        {
          figure: 'awarded',
          amountLovelace: '3000000',
          recordedOn: '2026-12-01',
        },
      ],
    );
    expect(awardItems(funds)).toEqual([{ kind: 'entity', amount: ada('3') }]);
  });

  it('is absent for a group and for an entity with no award', () => {
    expect(awardItems(entityFunds([], [], ['intersect']))).toBeUndefined();
    expect(awardItems(entityFunds([]))).toBeUndefined();
    expect(awardItems(undefined)).toBeUndefined();
  });

  it('stays out of the totals that the directory lists', () => {
    const funds = entityFunds([from(part(1_000_000n), action('a#0'))]);
    expect(awardedTotals(funds)).toEqual({ totals: [ada('1')] });
  });
});

describe('byAwarded', () => {
  it('orders by all ada, then dollars, then a true zero before nothing published', () => {
    const totals = (ada: string, usd = '0', usdm = '0'): AwardedTotals => ({
      totals: [
        { ticker: 'ADA', amount: ada },
        { ticker: 'USD', amount: usd },
        { ticker: 'USDM', amount: usdm },
      ],
    });
    const zero = entityFunds([part(0n)]);
    const empty = entityFunds([]);
    const cases: [string, EntityFunds, AwardedTotals | undefined][] = [
      ['group', { kind: 'on group page', groups: ['g'] }, undefined],
      ['unpublished', empty, { totals: [] }],
      ['zero', zero, { totals: [] }],
      ['usd', empty, totals('0', '100')],
      ['both dollars', empty, totals('0', '60', '60.5')],
      ['ada', empty, totals('9')],
      ['more ada', empty, totals('10.000001')],
      ['same ada, dollars', empty, totals('9', '1')],
    ];
    expect(
      byAwarded(
        cases.map(([id]) => ({ id })),
        new Map(cases.map(([id, funds]) => [id, funds])),
        new Map(cases.map(([id, , awards]) => [id, awards])),
      ).map(({ id }) => id),
    ).toEqual([
      'more ada',
      'same ada, dollars',
      'ada',
      'both dollars',
      'usd',
      'zero',
      'group',
      'unpublished',
    ]);
  });
});
