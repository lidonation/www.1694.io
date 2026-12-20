import { expect, test } from 'vitest';
import { shouldAnimate } from '@/lib/liquidGrowth';

const base = { height: 400, width: 800, path: '/en' };

test('growth on the same page flows', () => {
  expect(shouldAnimate(base, { ...base, height: 900 })).toBe(true);
});

test('shrinks land instantly so the footer never trails', () => {
  expect(shouldAnimate(base, { ...base, height: 120 })).toBe(false);
});

test('sub-pixel noise does not animate', () => {
  expect(shouldAnimate(base, { ...base, height: 400.4 })).toBe(false);
});

test('route changes and resizes land instantly', () => {
  expect(shouldAnimate(base, { ...base, height: 900, path: '/en/dreps' })).toBe(
    false,
  );
  expect(shouldAnimate(base, { ...base, height: 900, width: 390 })).toBe(false);
});
