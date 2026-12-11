import type { CycleFiguresSeed } from '@/services/cycleFigures.schema';
const source = {
  name: 'Chain snapshot',
  url: 'https://koios.rest',
  readAt: '2026-11-19',
};
const measured = <T>(value: T) => ({
  state: 'measured' as const,
  source,
  value,
});
export const chartSample: CycleFiguresSeed = {
  summary: {
    group: 'sample',
    cycle: '2025',
    bySource: [],
    series: {
      steps: [
        { key: 'submitted', count: measured(194) },
        { key: 'enacted', count: measured(37) },
      ],
      awardedAndDistributed: [
        {
          round: 'Round 1',
          amounts: measured({
            awarded: '6000000000000',
            distributed: '5541336000000',
          }),
        },
      ],
      withdrawalsByMonth: measured([
        { month: '2025-08', amount: '1234567123456' },
        { month: '2025-09', amount: '0' },
      ]),
      returnedToTreasury: measured({
        amount: '0',
        scanned: 'Two distribution transactions only',
        transactions: [],
      }),
      byScope: measured([{ label: 'Core', awarded: '1000000', returned: '0' }]),
      releases: measured([
        { label: 'First milestone', amount: '1000000', withdrawn: true },
        { label: 'Final milestone', amount: '2000000', withdrawn: false },
      ]),
      plannedSplit: {
        state: 'reported',
        source,
        value: [{ label: 'Development', amount: '3000000' }],
      },
    },
  },
  rounds: [],
};
