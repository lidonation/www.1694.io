import { test, expect, vi } from 'vitest';
import {
  cycleFiguresSchema,
  readCycleFigures,
} from '@/services/cycleFigures.schema';
const summary = { group: 'intersect', cycle: '2025', series: {}, bySource: [] };
test('validates actual API date-only sources and rejects invalid values instead of making zeros', () => {
  const data = {
    ...summary,
    series: {
      returnedToTreasury: {
        state: 'measured',
        source: {
          name: 'Koios',
          url: 'https://koios.rest',
          readAt: '2026-11-19',
        },
        value: { amount: '0', scanned: 'Two transactions', transactions: [] },
      },
    },
  };
  expect(
    cycleFiguresSchema.parse(data).series.returnedToTreasury?.value.amount,
  ).toBe('0');
  for (const amount of ['-1', 'NaN', '1.2', null])
    expect(() =>
      cycleFiguresSchema.parse({
        ...data,
        series: {
          returnedToTreasury: {
            ...data.series.returnedToTreasury,
            value: { ...data.series.returnedToTreasury.value, amount },
          },
        },
      }),
    ).toThrow();
});
test('scope-checks and deduplicates selected DAO round, preserving a failed sibling as missing', async () => {
  const read = vi.fn(async (path: string) => {
    if (path.includes('/round-2/')) throw new Error('Unavailable');
    return { ...summary, group: 'cardano-builder-dao', cycle: 'round-1' };
  });
  const data = await readCycleFigures('cardano-builder-dao', 'round-1', read);
  expect(read).toHaveBeenCalledTimes(2);
  expect(data.rounds[1]).toBeNull();
  await expect(
    readCycleFigures('other', '2025', async () => summary),
  ).rejects.toThrow('scope');
});
