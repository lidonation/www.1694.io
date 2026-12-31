import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import {
  hasStakeAddress,
  REMOVED_STAKE_ADDRESS,
  withoutStakeAddresses,
} from './stake-address';

const HASH = 'ab'.repeat(28);
const address = (prefix: string, header: string) => {
  const hex = header + HASH;
  return {
    hex,
    text: bech32.encode(prefix, bech32.toWords(Buffer.from(hex, 'hex')), 128),
  };
};

describe('stake addresses', () => {
  it.each([
    ['stake', 'e1'],
    ['stake', 'f1'],
    ['stake_test', 'e0'],
    ['stake_test', 'f0'],
  ])('finds %s with header %s in bech32 and hex', (prefix, header) => {
    const { hex, text } = address(prefix, header);
    for (const form of [text, text.toUpperCase(), hex, hex.toUpperCase()]) {
      expect(hasStakeAddress(form)).toBe(true);
      expect(
        withoutStakeAddresses({ a: [`Pay ${form}, then 0x${form}.`], n: 1 }),
      ).toEqual({
        a: [`Pay ${REMOVED_STAKE_ADDRESS}, then 0x${REMOVED_STAKE_ADDRESS}.`],
        n: 1,
      });
    }
  });

  it('leaves other identifiers alone', () => {
    const others = {
      transaction: `e1${'ab'.repeat(31)}`,
      policy: `e1${'ab'.repeat(27)}`,
      drep: `22${HASH}`,
      pool: 'pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunn2q3lkdy',
      action:
        'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
      word: 'stake1 and stake_test1',
      missing: null,
    };
    expect(withoutStakeAddresses(others)).toEqual(others);
  });
});
