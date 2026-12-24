/** Each distinct reason once, for a job error that staff read on the dashboard. */
export const failureReasons = (
  errors: readonly unknown[],
  read = (error: unknown) =>
    error instanceof Error ? error.message : 'unknown error',
) => [...new Set(errors.map(read))].join(', ');

export const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;
