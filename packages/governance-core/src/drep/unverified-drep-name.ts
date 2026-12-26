import { drepGivenName } from './drep-given-name';
import type { MetadataFetcher } from '../../action-surveys/shared/metadata-fetcher';

// A DRep whose anchor no longer matches its on-chain hash keeps a readable
// name, flagged as unverified. Nothing else from that document is served:
// whoever controls the URL can change it without an update certificate.
const timeoutMs = 2_500;
const nameCacheMs = 30 * 60_000;
const failureCacheMs = 60_000;
const maxCachedNames = 512;
const maxNameLength = 80;

type Entry = { expiresAt: number; name: Promise<string | null> };
const names = new Map<string, Entry>();

function readName(bytes: Buffer): string | null {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const given = drepGivenName(JSON.parse(text) as unknown);
  const clean = [...(given ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '')]
    .slice(0, maxNameLength)
    .join('')
    .trim();
  return clean || null;
}

/** The givenName at an anchor whose document failed hash verification. */
export function unverifiedDrepName(
  fetcher: Pick<MetadataFetcher, 'fetch'>,
  url: string,
): Promise<string | null> {
  const cached = names.get(url);
  if (cached && Date.now() < cached.expiresAt) return cached.name;
  const entry: Entry = {
    expiresAt: Date.now() + nameCacheMs,
    name: Promise.resolve()
      .then(() => fetcher.fetch(url, timeoutMs))
      .then(readName)
      .catch(() => null),
  };
  void entry.name.then((name) => {
    if (name === null) entry.expiresAt = Date.now() + failureCacheMs;
  });
  names.delete(url);
  names.set(url, entry);
  while (names.size > maxCachedNames)
    names.delete(names.keys().next().value as string);
  return entry.name;
}

export function clearUnverifiedDrepNames() {
  names.clear();
}
