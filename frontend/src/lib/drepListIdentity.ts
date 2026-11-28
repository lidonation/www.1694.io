/** CIP-129 list identity; do not change the legacy convertString helper. */
export function shortenDRepId(id: string): string {
  return id.length <= 19 ? id : `${id.slice(0, 13)}…${id.slice(-5)}`;
}

export function drepListName(name: unknown): string | null {
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

export function drepInitials(name: unknown): string {
  const parts = drepListName(name)?.split(/\s+/u).filter(Boolean) ?? [];
  return parts.length
    ? [parts[0], ...(parts.length > 1 ? [parts.at(-1)!] : [])]
        .map((part) => Array.from(part)[0])
        .join('')
    : '—';
}
