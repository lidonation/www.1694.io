import { describe, expect, it } from 'vitest';
import { awardedTotals, byAwarded } from './entity-totals';
import {
  entityFunds,
  type FundsPart,
  type UsdmAgreement,
} from './entity-funds';
import type { AwardedTotals, EntityFunds } from './entity-funds.contract';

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
