/**
 * A database error for the dashboard: its code says what went wrong, while its message can
 * quote the values of a row.
 */
export function databaseFailure(label: string, error: unknown) {
  const { code, name } = (error ?? {}) as { code?: string; name?: string };
  return new Error(`${label}: database error ${code ?? name ?? 'unknown'}`);
}
