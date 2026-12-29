/**
 * Type and place of an unexpected error, for a log that must not hold what a
 * visitor sent: the message of an error can quote it.
 */
export function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return 'not an error';
  const frames =
    error.stack?.replace(error.message, '').match(/^ {4}at .*$/gm) ?? [];
  return [error.constructor.name, ...frames].join('\n');
}
