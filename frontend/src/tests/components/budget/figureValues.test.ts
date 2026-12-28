import { expect, test } from 'vitest';
import {
  decimalText,
  figureDifference,
  isNumericFigure,
  isZeroFigure,
  numericText,
} from '@/components/budget/figureValues';
import type { BudgetFigureValue } from '@/components/budget/figures.types';

test('seeded ADA differences preserve every lovelace across large values', () => {
  let seed = BigInt('375');
  for (let i = 0; i < 100; i++) {
    seed =
      (seed * BigInt('1664525') + BigInt('1013904223')) % BigInt('4294967296');
    const left = BigInt('9007199254740993000000') + seed,
      right = left + BigInt(i);
    expect(
      figureDifference(
        { kind: 'ada', lovelace: left.toString() },
        { kind: 'ada', lovelace: right.toString() },
      ),
    ).toEqual({ kind: 'ada', lovelace: i.toString() });
    expect(
      figureDifference(
        { kind: 'ada', lovelace: right.toString() },
        { kind: 'ada', lovelace: left.toString() },
      ),
    ).toEqual({ kind: 'ada', lovelace: i.toString() });
  }
});
test('never compares quotations, missing states or incompatible units', () => {
  const values: BudgetFigureValue[] = [
    { kind: 'quote', text: '20 ADA' },
    { kind: 'not-published' },
    { kind: 'not-imported' },
    { kind: 'count', value: 20 },
    { kind: 'token', ticker: 'USDM', amount: '20' },
  ];
  for (const value of values)
    expect(
      figureDifference({ kind: 'ada', lovelace: '20000000' }, value),
    ).toBeNull();
});
test('numeric input is validated instead of producing invented zeroes or dashes', () => {
  for (const lovelace of ['', 'NaN', '-1', '1.2', '1e6'])
    expect(() => numericText({ kind: 'ada', lovelace }, 'en')).toThrow(
      RangeError,
    );
  for (const value of [NaN, Infinity, -1, 0.1, Number.MAX_SAFE_INTEGER + 1])
    expect(() => numericText({ kind: 'count', value }, 'en')).toThrow(
      RangeError,
    );
  expect(numericText({ kind: 'percent', value: 83 }, 'en')).toBe('83%');
});
test('zero checks are exact for every numeric kind and only numeric kinds qualify', () => {
  expect(isZeroFigure({ kind: 'ada', lovelace: '0' })).toBe(true);
  expect(
    isZeroFigure({ kind: 'ada', lovelace: '9007199254740993000000' }),
  ).toBe(false);
  expect(isZeroFigure({ kind: 'count', value: 0 })).toBe(true);
  expect(isZeroFigure({ kind: 'percent', value: 0.01 })).toBe(false);
  expect(isNumericFigure({ kind: 'percent', value: 0 })).toBe(true);
  expect(isNumericFigure({ kind: 'quote', text: '0' })).toBe(false);
  expect(isNumericFigure({ kind: 'not-published' })).toBe(false);
});

test('numeric API ADA adaptation handles exponent notation and rounds only at the lovelace boundary', async () => {
  const { adaSourceValue } = await import('@/components/budget/figureValues');
  expect(adaSourceValue(0)).toEqual({ kind: 'ada', lovelace: '0' });
  expect(adaSourceValue(0.000001)).toEqual({ kind: 'ada', lovelace: '1' });
  expect(adaSourceValue(0.0000005)).toEqual({ kind: 'ada', lovelace: '1' });
  expect(adaSourceValue(1e21)).toEqual({
    kind: 'ada',
    lovelace: '1000000000000000000000000000',
  });
  expect(adaSourceValue(277066.8)).toEqual({
    kind: 'ada',
    lovelace: '277066800000',
  });
  expect(() => adaSourceValue(Infinity)).toThrow('Invalid ADA');
  expect(() => adaSourceValue(-1)).toThrow('Invalid ADA');
});

test('a decimal string keeps every digit', () => {
  expect(decimalText('9007199254740993.000001', 'en')).toBe(
    '9,007,199,254,740,993.000001',
  );
  expect(decimalText('791390.75', 'de')).toBe('791.390,75');
});
