import { expect, test } from 'vitest';
import { votingPowerShare } from '@/lib/votingPowerShare';

test.each([
  [447, 1000, '44.7%'],
  [31.9, 1000, '3.19%'],
  [0.001, 1000, '<0.01%'],
  [0, 1000, '0%'],
  [100, 1000, '10.0%'],
  [1, 10000, '0.01%'],
  [null, 1000, '—'],
  [1, 0, '—'],
  [1, null, '—'],
  [-1, 100, '—'],
  [' ', 100, '—'],
  [Infinity, 10, '—'],
])('directory share %s / %s', (value, total, expected) => {
  expect(votingPowerShare(value, total, 'en', 'directory')).toBe(expected);
});
test('delegator precision and locale, including automatic-option sized amounts', () => {
  expect(votingPowerShare(447, 1000, 'en', 'delegator')).toBe('44.70%');
  expect(votingPowerShare(0, 1000, 'en', 'delegator')).toBe('0.00%');
  expect(votingPowerShare(31.9, 1000, 'de', 'delegator')).toBe('3,19 %');
  expect(votingPowerShare('0.001', '1000', 'en', 'delegator')).toBe('<0.01%');
});
