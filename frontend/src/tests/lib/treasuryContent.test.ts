import { expect, test } from 'vitest';
import {
  treasuryFigures,
  treasuryRows,
  limitProgress,
  toLovelace,
  lovelaceTotal,
} from '@/components/analytics/treasuryModel';
import { treasuryFixture } from '../fixtures/treasury';

test('four figures use exact selected endpoints and complete totals', () => {
  const data = treasuryFixture();
  expect(treasuryFigures(data)).toEqual({
    balance: '20000000000000001',
    change: '10000000000000000',
    withdrawn: '4000000',
    count: 2,
    donated: '4000000',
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
    donations: '4.000000',
  });
  const pots = treasuryRows(data.pots.data!, data.network, ['balance']);
  expect(pots[0].values.balance).toBe('10000000000.000001');
});
test('NCL ratios retain actual exceeded amount but clamp visual and epoch bars', () => {
  const ncl = treasuryFixture().netChangeLimit.data!;
  expect(limitProgress(ncl)).toMatchObject({ withdrawn: 0.25, epochs: 0.5 });
  expect(
    limitProgress({ ...ncl, withdrawn: '30000000', throughEpoch: 900 }),
  ).toMatchObject({ withdrawn: 1, epochs: 1 });
  expect(limitProgress({ ...ncl, withdrawn: null }).withdrawn).toBeNull();
});
test('NCL progress reports elapsed epochs and survives a zero-length limit', () => {
  const ncl = treasuryFixture().netChangeLimit.data!;
  expect(limitProgress(ncl)).toMatchObject({ passed: 50, span: 100 });
  expect(limitProgress({ ...ncl, throughEpoch: 900 }).passed).toBe(100);
  const single = limitProgress({ ...ncl, lastEpoch: ncl.firstEpoch });
  expect(single.epochs).toBe(1);
  expect(single.span).toBe(0);
});
test('malformed lovelace strings read as unavailable instead of throwing', () => {
  expect(toLovelace('12')).toBe(BigInt(12));
  expect(toLovelace('-3')).toBe(BigInt(-3));
  for (const bad of ['1.5', '', 'abc', null])
    expect(toLovelace(bad)).toBeNull();
  expect(lovelaceTotal(['1', '2'])).toBe('3');
  expect(lovelaceTotal(['1', null])).toBeNull();
  expect(lovelaceTotal(['1', '2.5'])).toBeNull();
  const data = treasuryFixture();
  data.pots.data!.at(-1)!.balance = 'not-a-number';
  expect(() => treasuryFigures(data)).not.toThrow();
  expect(treasuryFigures(data).change).toBeNull();
  expect(
    limitProgress({ ...data.netChangeLimit.data!, withdrawn: '1e6' }).withdrawn,
  ).toBeNull();
});

test('donation evidence fixtures reconcile to the epoch bars and income', () => {
  const data = treasuryFixture();
  for (const point of data.donations.data!.series) {
    expect(
      lovelaceTotal(
        data.donations
          .data!.rows.filter((row) => row.epoch === point.epoch)
          .map((row) => row.amount),
      ),
    ).toBe(point.amount);
    expect(
      data.income.data!.find((row) => row.epoch === point.epoch)?.donations,
    ).toBe(point.amount);
  }
});
