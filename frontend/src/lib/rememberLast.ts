/**
 * Reuses the last result while the arguments stay the same, across requests.
 * For costly pure work on one slowly changing document; callers share the
 * result, so they must not change it.
 */
export function rememberLast<Args extends unknown[], Result>(
  compute: (...args: Args) => Result,
): (...args: Args) => Result {
  let last: { args: Args; result: Result } | undefined;
  return (...args) => {
    if (
      last?.args.length !== args.length ||
      !args.every((arg, index) => Object.is(arg, last?.args[index]))
    )
      last = { args, result: compute(...args) };
    return last!.result;
  };
}
