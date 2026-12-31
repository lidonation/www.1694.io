import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import type { BudgetFigureValue, NumericFigure } from './figures.types';

export function isNumericFigure(
  value: BudgetFigureValue,
): value is NumericFigure {
  return (
    value.kind === 'ada' || value.kind === 'count' || value.kind === 'percent'
  );
}

export function isZeroFigure(value: NumericFigure) {
  const number = numericValue(value);
  return typeof number === 'bigint' ? number === BigInt(0) : number === 0;
}

export function numericValue(value: BudgetFigureValue): bigint | number | null {
  if (value.kind === 'ada') {
    if (!/^\d+$/.test(value.lovelace)) throw new RangeError('Invalid lovelace');
    return BigInt(value.lovelace);
  }
  if (value.kind === 'count') {
    if (!Number.isSafeInteger(value.value) || value.value < 0)
      throw new RangeError('Invalid count');
    return value.value;
  }
  if (value.kind === 'percent') {
    if (!Number.isFinite(value.value) || value.value < 0 || value.value > 100)
      throw new RangeError('Invalid percentage');
    return value.value;
  }
  return null;
}

export function numericText(value: NumericFigure, locale: string) {
  numericValue(value);
  if (value.kind === 'ada')
    return adaValue(
      lovelaceAdaValue(value.lovelace),
      locale,
      'full',
      'signing',
    );
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
    ...(value.kind === 'percent'
      ? { style: 'percent', maximumFractionDigits: 2 }
      : {}),
  }).format(value.kind === 'percent' ? value.value / 100 : value.value);
}

/** Intl keeps a decimal string exact, unlike an intermediate Number. */
export const decimalText = (amount: string, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(
    amount as `${number}`,
  );

export function numericSpeech(value: NumericFigure, locale: string) {
  if (value.kind !== 'ada') return numericText(value, locale);
  numericValue(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(
    lovelaceAdaValue(value.lovelace) as `${number}`,
  );
}

export function figureDifference(
  left: BudgetFigureValue,
  right: BudgetFigureValue,
): NumericFigure | null {
  if (left.kind !== right.kind) return null;
  const a = numericValue(left),
    b = numericValue(right);
  if (a === null || b === null) return null;
  if (typeof a === 'bigint' && typeof b === 'bigint')
    return { kind: 'ada', lovelace: (a >= b ? a - b : b - a).toString() };
  if (typeof a === 'number' && typeof b === 'number' && left.kind !== 'ada')
    return { kind: left.kind as 'count' | 'percent', value: Math.abs(a - b) };
  return null;
}

export function adaSourceValue(value: number): NumericFigure {
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError('Invalid ADA source value');
  // Numeric API values are already rounded; decimal serialization avoids further binary scaling drift.
  const [mantissa, exponent = '0'] = value.toString().split(/[eE]/);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  const places = Number(exponent) - fraction.length + 6;
  if (places >= 0)
    return {
      kind: 'ada',
      lovelace: (BigInt(digits) * BigInt(10) ** BigInt(places)).toString(),
    };
  const divisor = BigInt(10) ** BigInt(-places);
  return {
    kind: 'ada',
    lovelace: ((BigInt(digits) + divisor / BigInt(2)) / divisor).toString(),
  };
}

/** Maps an absent figure's availability to the FigureStub state. */
export function missingFigureState(availability: string) {
  if (availability === 'not awarded') return 'not-awarded';
  if (availability === 'not applicable') return 'not-applicable';
  return availability === 'not published' ? 'not-published' : 'not-imported';
}
