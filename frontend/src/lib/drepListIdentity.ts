import { urls } from '@/constants';
import { publicMetadataUrl } from './publicMetadataUrl';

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

const ipfsPicture = /^ipfs:\/\/[a-z0-9]+(?:\/\S*)?$/i;

/** The one picture policy: ipfs:// or a credential-free http(s) URL, always through the proxy. */
export function drepPictureSrc(contentUrl: unknown): string | undefined {
  if (typeof contentUrl !== 'string') return undefined;
  const value = contentUrl.trim();
  if (!value) return undefined;
  if (ipfsPicture.test(value)) return drepMediaUrl(value);
  return drepMediaUrl(publicMetadataUrl(value));
}

/** Whether a row's metadata could not be read or does not match its on-chain hash. */
export const isUnprovenMetadata = (status: unknown) =>
  status === 'unavailable' || status === 'unverified';

/**
 * The picture a DRep row publishes, for DRepAvatar's `contentUrl`: null when it
 * has none to show, undefined when the row left its metadata out (search hits
 * do) and the avatar must look it up.
 */
export function drepRowPicture(row: {
  metadataStatus?: string | null;
  metadata?: unknown;
}): unknown {
  if (isUnprovenMetadata(row.metadataStatus)) return null;
  if (!row.metadata) return row.metadataStatus === 'loaded' ? undefined : null;
  const { json_metadata: document } = row.metadata as {
    json_metadata?: { body?: { image?: { contentUrl?: unknown } } } | null;
  };
  return document?.body?.image?.contentUrl ?? null;
}
