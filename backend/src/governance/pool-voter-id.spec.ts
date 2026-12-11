import { bech32 } from 'bech32';
import { expect, it } from 'vitest';
import { poolVoterId } from './pool-voter-id';

const pool = bech32.encode(
  'pool',
  bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
);

it('normalizes pool key hashes and bech32 to the same identity without accepting other credentials', () => {
  expect(poolVoterId('ab'.repeat(28))).toBe(pool);
  expect(poolVoterId(pool)).toBe(pool);
  expect(
    poolVoterId(bech32.encode('drep', bech32.toWords(Buffer.alloc(28)))),
  ).toBeNull();
  expect(poolVoterId('bad')).toBeNull();
});
