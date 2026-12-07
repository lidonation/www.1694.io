import { HttpException } from '@nestjs/common';

const SPLIT_CODES = new Set([
  'voting_transaction_too_large',
  'batch_duplicate_survey',
]);

function splits(error: unknown) {
  if (!(error instanceof HttpException)) return false;
  const response = error.getResponse();
  return (
    typeof response === 'object' &&
    'code' in response &&
    SPLIT_CODES.has(response.code as string)
  );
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
    groups.push({ ...best, votes: votes.slice(start, start + fits) });
    start += fits;
  }
  return groups;
}
