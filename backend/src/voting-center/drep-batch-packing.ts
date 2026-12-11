import { feeErrorCode } from '../voting-center-fees/fees.contract';

const SPLIT_CODES = new Set([
  'voting_transaction_too_large',
  'batch_duplicate_survey',
]);

function splits(error: unknown) {
  const code = feeErrorCode(error);
  return code !== undefined && SPLIT_CODES.has(code);
}

/**
 * Each group is the longest prefix of the remaining votes that can still be
 * encoded; growing a prefix only adds bytes and survey responses, so the
 * boundary is found by doubling then bisecting instead of one build per vote.
 */
export function packDrepVotes<T, M>(
  votes: readonly T[],
  measure: (votes: T[]) => M,
) {
  const groups: ({ votes: T[] } & M)[] = [];
  let start = 0;
  while (start < votes.length) {
    const group = packDrepPrefix(votes, start, measure);
    groups.push(group);
    start += group.votes.length;
  }
  return groups;
}

export function packDrepPrefix<T, M>(
  votes: readonly T[],
  start: number,
  measure: (votes: T[]) => M,
): { votes: T[] } & M {
  const left = votes.length - start;
  const attempt = (count: number) => {
    try {
      return measure(votes.slice(start, start + count));
    } catch (error) {
      if (splits(error)) return undefined;
      throw error;
    }
  };
  let fits = 1;
  let best = measure(votes.slice(start, start + 1));
  let fails = left + 1;
  while (fits < left && fails > left) {
    const count = Math.min(left, fits * 2);
    const measured = attempt(count);
    if (measured === undefined) fails = count;
    else [fits, best] = [count, measured];
  }
  while (fails - fits > 1 && fails <= left) {
    const count = Math.floor((fits + fails) / 2);
    const measured = attempt(count);
    if (measured === undefined) fails = count;
    else [fits, best] = [count, measured];
  }
  return { ...best, votes: votes.slice(start, start + fits) };
}
