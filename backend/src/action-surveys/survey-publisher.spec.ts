import { expect, test } from 'vitest';
import { batchTtl } from './survey-publisher';

test('a definition batch cannot stay valid into the next epoch', () => {
  const tip = { slot: 10_000, time: 1_800_000_000 };
  expect(batchTtl(tip, tip.time + 86_400)).toBe(10_300);
  expect(batchTtl(tip, tip.time + 100)).toBe(10_099);
  expect(batchTtl(tip, tip.time + 1)).toBeNull();
});
