import { describe, expect, test } from 'vitest';
import { combineCycleSummaries } from '@/lib/combineCycleSummaries';
import type { CycleSummary } from '@/services/cycleSummary.types';
import { closed, lump, open, source } from '../fixtures/cycleSummary';

type Closed = typeof closed;
const second = (change: (summary: Closed) => void = () => {}) => {
  const summary = structuredClone(closed);
  summary.cycle = '2026';
  change(summary);
  return summary;
};
const record = (
  cycle: string,
  paid: string,
  pot: 'treasury' | 'reserves' = 'treasury',
): CycleSummary => ({
  group: 'mir-withdrawals',
  cycle,
  kind: 'historical-record',
  series: {},
  bySource: [],
  cards: {
    pot,
    paid: { state: 'measured', source, value: paid },
    withdrawals: { state: 'measured', source, value: 2 },
  },
});

describe('cycles that can be added', () => {
  test('payments from one pot, exact to the lovelace', () => {
    expect(
      combineCycleSummaries([
        record('2022', '81108324809660001'),
        record('2023', '9'),
        record('2024', '1'),
      ]),
    ).toMatchObject({
      cycle: '2022,2023,2024',
      cards: {
        pot: 'treasury',
        paid: { state: 'measured', value: '81108324809660011' },
        withdrawals: { value: 6 },
      },
    });
  });

  test('closed per-proposal cycles, every part of every card', () => {
    expect(combineCycleSummaries([closed, second()])).toMatchObject({
      kind: 'closed-per-proposal',
      cards: {
        reachedChain: { linked: { value: 78 }, submitted: { value: 388 } },
        governanceOutcome: {
          value: { enacted: 74, notRatified: 4, inVoting: 0 },
        },
        awardedAndDistributed: {
          awarded: { value: '541060000000000' },
          paid: { value: '431120000000000' },
          distribution: {
            value: { paid: '431120000000000', scheduled: '109940000000000' },
          },
        },
        returnedToTreasury: { value: { amount: '0', transactions: [] } },
      },
    });
  });

  test('a figure that is missing everywhere for one reason stays missing', () => {
    const missing = {
      state: 'not imported' as const,
      source: null,
      reason: 'None.',
    };
    const without = (summary: Closed) => {
      summary.cards.reachedChain.submitted = missing;
    };
    const first = structuredClone(closed);
    without(first);
    expect(combineCycleSummaries([first, second(without)])).toMatchObject({
      cards: { reachedChain: { linked: { value: 78 }, submitted: missing } },
    });
  });
});

describe('cycles that must stay apart', () => {
  const returned = (summary: Closed) => {
    summary.cards.returnedToTreasury = {
      state: 'measured',
      source,
      value: {
        amount: '5',
        scanned: 'All',
        transactions: [{ txId: 'a', date: '2026-01-01', amount: '5' }],
      },
    };
  };
  const firstReturned = structuredClone(closed);
  returned(firstReturned);
  const cases: [string, CycleSummary[]][] = [
    [
      'treasury and reserves',
      [record('2022', '1'), record('r', '1', 'reserves')],
    ],
    ['one lump sum', [lump, { ...lump, cycle: 'round-2' }]],
    ['open and closed', [closed, open]],
    ['two open cycles', [open, { ...open, cycle: 'later' }]],
    [
      'a figure that one cycle lacks',
      [
        closed,
        second((s) => {
          s.cards.awardedAndDistributed.paid = {
            state: 'failed',
            source: null,
            reason: 'x',
          };
        }),
      ],
    ],
    [
      'reads of different days',
      [
        closed,
        second((s) => {
          s.cards.reachedChain.linked = {
            state: 'measured',
            source: { ...source, readAt: '2026-12-01' },
            value: 1,
          };
        }),
      ],
    ],
    [
      'one source name at two addresses',
      [
        closed,
        second((s) => {
          s.cards.reachedChain.linked = {
            state: 'measured',
            source: { ...source, url: 'https://example.org/another' },
            value: 1,
          };
        }),
      ],
    ],
    [
      'measured and reported',
      [
        closed,
        second((s) => {
          s.cards.reachedChain.linked = { state: 'reported', source, value: 1 };
        }),
      ],
    ],
    [
      'a report of one cycle',
      [
        closed,
        second((s) => {
          s.bySource = lump.bySource;
        }),
      ],
    ],
    ['one return listed twice', [firstReturned, second(returned)]],
  ];
  test.each(cases)('%s', (_, summaries) => {
    expect(combineCycleSummaries(summaries)).toBeNull();
  });
  test('a figure that failed in every cycle', () => {
    const fail = (s: Closed) => {
      s.cards.reachedChain.linked = {
        state: 'failed',
        source: null,
        reason: 'x',
      };
    };
    const first = structuredClone(closed);
    fail(first);
    expect(combineCycleSummaries([first, second(fail)])).toBeNull();
  });
});
