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

it('finds each group boundary with a logarithmic number of builds', () => {
  const votes = Array.from({ length: 120 }, (_, i) => i);
  let builds = 0;
  const groups = packDrepVotes(votes, (group) => {
    builds += 1;
    if (group.length > 37) feeError('voting_transaction_too_large', 422);
    return { size: group.length };
  });
  expect(groups.map((group) => group.votes.length)).toEqual([37, 37, 37, 9]);
  expect(groups.flatMap((group) => group.votes)).toEqual(votes);
  expect(builds).toBeLessThan(50);
});

it('splits before a second response to the same survey', () => {
  const groups = packDrepVotes(['a', 'b', 'a', 'c'], (group) => {
    if (new Set(group).size !== group.length)
      feeError('batch_duplicate_survey', 422);
    return {};
  });
  expect(groups.map((group) => group.votes)).toEqual([
    ['a', 'b'],
    ['a', 'c'],
  ]);
});

it('returns the eight-vote worked example as two server-sized transactions', () => {
  const votes = [3160, 3160, 3160, 3160, 3160, 3125, 3125, 3126];
  const groups = packDrepVotes(votes, (items) => {
    const size = 102 + items.reduce((a, b) => a + b, 0);
    if (size + 128 > LIMIT) feeError('voting_transaction_too_large', 422);
    return { size, maxTxSize: LIMIT };
  });
  expect(groups.map(({ votes, size }) => [votes.length, size])).toEqual([
    [5, 15902],
    [3, 9478],
  ]);
});
