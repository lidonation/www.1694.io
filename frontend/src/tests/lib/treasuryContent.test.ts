import { expect, test } from 'vitest';
import {
  treasuryFigures,
  treasuryRows,
  limitProgress,
} from '@/components/analytics/treasuryModel';
import { treasuryFixture } from '../fixtures/treasury';

test('four figures use exact selected endpoints and complete totals', () => {
  const data = treasuryFixture();
  expect(treasuryFigures(data)).toEqual({
    balance: '20000000000000001',
    change: '10000000000000000',
    withdrawn: '4000000',
    count: 2,
    donated: '1000000',
  });
  data.pots.data!.pop();
  expect(treasuryFigures(data).balance).toBeNull();
  expect(treasuryFigures(data).change).toBeNull();
});
test('one failed source never becomes zero or affects another source', () => {
  const data = treasuryFixture();
  data.donations = { ...data.donations, status: 'unavailable', data: null };
  expect(treasuryFigures(data).donated).toBeNull();
  expect(treasuryFigures(data).withdrawn).toBe('4000000');
});
test('income series reconcile exactly, including values beyond Number precision', () => {
  const data = treasuryFixture();
  const rows = treasuryRows(data.income.data!, data.network, [
    'fromReserves',
    'fromFees',
    'donations',
  ]);
  expect(rows[0].values).toEqual({
    fromReserves: '3.000000',
    fromFees: '2.000000',
    donations: '1.000000',
  });
  const pots = treasuryRows(data.pots.data!, data.network, ['balance']);
  expect(pots[0].values.balance).toBe('10000000000.000001');
});
test('NCL ratios retain actual exceeded amount but clamp visual and epoch bars', () => {
  const ncl = treasuryFixture().netChangeLimit.data!;
  expect(limitProgress(ncl)).toEqual({ withdrawn: 0.25, epochs: 0.5 });
  expect(
    limitProgress({ ...ncl, withdrawn: '30000000', throughEpoch: 900 }),
  ).toEqual({ withdrawn: 1, epochs: 1 });
  expect(limitProgress({ ...ncl, withdrawn: null }).withdrawn).toBeNull();
});
