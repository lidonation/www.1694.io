import { urls } from '@/constants';

/** CIP-129 list identity; do not change the legacy convertString helper. */
export function shortenDRepId(id: string): string {
  return id.length <= 19 ? id : `${id.slice(0, 13)}…${id.slice(-5)}`;
}

export function drepListName(name: unknown): string | null {
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

export function drepInitials(name: unknown): string {
  const parts = drepListName(name)?.split(/\s+/u).filter(Boolean) ?? [];
  if (!parts.length) return '—';
  const ends = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return ends.map((part) => Array.from(part)[0]).join('');
}

/**
 * DRep metadata pictures are self-declared URLs (often ipfs://). Load them
 * through the API media proxy, as every other DRep avatar does, so visitors'
 * browsers never contact a DRep-chosen host.
 */
export function drepMediaUrl(contentUrl: unknown): string | undefined {
  if (typeof contentUrl !== 'string' || !contentUrl.trim()) return undefined;
  const assetUrl = encodeURIComponent(contentUrl.trim());
  return `${urls.baseServerUrl}/dreps/media?assetUrl=${assetUrl}`;
}
