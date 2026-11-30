/** Escapes `%`, `_` and `\` so ILIKE compares user input literally (PostgreSQL's default escape is `\`). */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
