import { HttpException } from '@nestjs/common';

function batchErrorCode(error: unknown) {
  if (!(error instanceof HttpException)) return;
  const response = error.getResponse();
  if (typeof response === 'object' && 'code' in response) return response.code;
}

/** A prefix stays together until the next complete vote cannot be encoded in it. */
export function packDrepVotes<T, M>(
  votes: readonly T[],
  measure: (votes: T[]) => M,
) {
  const groups: { votes: T[]; measured: M }[] = [];
  let current: (typeof groups)[number] | undefined;
  for (const vote of votes) {
    const next: T[] = [...(current?.votes ?? []), vote];
    try {
      current = { votes: next, measured: measure(next) };
    } catch (error) {
      const code = batchErrorCode(error);
      if (
        !current ||
        (code !== 'voting_transaction_too_large' &&
          code !== 'batch_duplicate_survey')
      )
        throw error;
      groups.push(current);
      current = { votes: [vote], measured: measure([vote]) };
    }
  }
  if (current) groups.push(current);
  return groups.map(({ votes, measured }) => ({ votes, ...measured }));
}
