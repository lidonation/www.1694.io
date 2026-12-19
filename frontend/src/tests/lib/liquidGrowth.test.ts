import { expect, test } from 'vitest';
import { shouldAnimate } from '@/lib/liquidGrowth';

const base = { height: 400, width: 800, path: '/en' };

test('height changes on the same page flow', () => {
  expect(shouldAnimate(base, { ...base, height: 900 })).toBe(true);
  expect(shouldAnimate(base, { ...base, height: 120 })).toBe(true);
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
