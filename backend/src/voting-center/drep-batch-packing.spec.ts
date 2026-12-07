import { expect, it } from 'vitest';
import { HttpException } from '@nestjs/common';
import { feeError } from '../voting-center-fees/fees.contract';
import { packDrepVotes } from './drep-batch-packing';

const LIMIT = 16_384;
const measure = (votes: number[]) => {
  const size = 102 + votes.length * 3160;
  if (size + 128 > LIMIT) feeError('voting_transaction_too_large', 422);
  return { size, maxTxSize: LIMIT, feeLovelace: '200000' };
};

it.each([1, 8, 20, 120])(
  'packs %i votes in order at the size limit',
  (count) => {
    const votes = Array.from({ length: count }, (_, i) => i);
    const groups = packDrepVotes(votes, measure);
    expect(groups.flatMap((group) => group.votes)).toEqual(votes);
    expect(groups.map((group) => group.votes.length)).toEqual(
      Array.from({ length: Math.ceil(count / 5) }, (_, i) =>
        Math.min(5, count - i * 5),
      ),
    );
    expect(groups.every((group) => group.size + 128 <= LIMIT)).toBe(true);
  },
);

it('rejects a single oversized vote and propagates unrelated failures', () => {
  expect(() =>
    packDrepVotes([0], () => feeError('voting_transaction_too_large', 422)),
  ).toThrow(HttpException);
  expect(() =>
    packDrepVotes([0, 1], (votes) =>
      votes.length === 2
        ? feeError('wallet_funding_insufficient', 409)
        : measure(votes),
    ),
  ).toThrow('wallet_funding_insufficient');
});
