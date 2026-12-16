import { expect, test } from 'vitest';
import { isValidDonation } from '@/lib/cardano/votingCenterFees';

test.each([
  ['2', true],
  ['10.5', true],
  ['2.123456', true],
  ['', false],
  ['1.99', false],
  ['2.1234567', false],
  ['five', false],
])('isValidDonation(%j) is %s', (value, expected) => {
  expect(isValidDonation(value)).toBe(expected);
});
