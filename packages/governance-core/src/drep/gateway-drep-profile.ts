import { bech32 } from 'bech32';
import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { drepProfileFields } from '../common/drep-profile-fields';
import { METADATA_MAX_BYTES } from '../../action-surveys/shared/metadata-limits';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import type { MetadataFetcher } from '../../action-surveys/shared/metadata-fetcher';
import { unverifiedDrepName } from './unverified-drep-name';
import {
  formatLovelaceAsAda,
  isVotingOption,
} from '../governance/drep-stake.util';

const profileTimeoutMs = 2_500;
// Settled profiles kept per process. A document is at most METADATA_MAX_BYTES
// (1 MiB), so this bounds the cache to 64 MiB in the worst case.
const maxCachedProfiles = 64;
// A DRep's detail (stake, active, retired) changes at most once per block and
// its voting power is only recalculated per epoch; its metadata anchor changes
// only with an update certificate. Five minutes of staleness is invisible to
// readers and keeps one busy DRep page to about 12 gateway loads an hour.
const profileCacheMs = 5 * 60_000;
// Failed or partial loads are retried soon, but not on every request.
const retryCacheMs = 10_000;

const detailSchema = z.object({
  drep_id: z.string(),
  hex: z.string().nullable(),
  amount: z
    .string()
    .refine(
      (amount) =>
        /^\d{1,17}$/.test(amount) && BigInt(amount) <= MAX_ADA_SUPPLY_LOVELACE,
    ),
  active: z.boolean(),
  retired: z.boolean(),
  has_script: z.boolean(),
});
const anchorSchema = z.object({
  drep_id: z.string(),
  url: z.string().min(1),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  json_metadata: z.unknown(),
  error: z.object({ code: z.string() }).nullish(),
});
const documentSchema = z.looseObject({
  body: z.looseObject({ references: z.array(z.unknown()).nullish() }),
});
type Detail = z.infer<typeof detailSchema>;
type Anchor = Pick<z.infer<typeof anchorSchema>, 'url' | 'hash'>;
export type Metadata =
  | {
      status: 'loaded';
      anchor: Anchor;
      document: z.infer<typeof documentSchema>;
    }
  | { status: 'none' | 'missing' }
  | { status: 'invalid' | 'unavailable'; anchor?: Anchor };
type FoundProfile = { status: 'found'; detail: Detail; metadata: Metadata };
type Profile = FoundProfile | { status: 'not-found' | 'unavailable' };

type Entry = { expiresAt: number; result: Promise<Profile> };
type Cache = {
  // Settled results only, oldest first; never larger than maxCachedProfiles.
  entries: Map<string, Entry>;
  // Loads in progress, so concurrent requests for one DRep share a single
  // load. Each entry is removed when its load settles, which the shared
  // profileTimeoutMs deadline bounds, so in-flight loads never pin the cache.
  inFlight: Map<string, Promise<Profile>>;
};
const caches = new WeakMap<BlockfrostService, Cache>();

/** The CIP-129 form of a DRep ID or automatic option; null when it is neither. */
export function profileCredential(id: string): string | null {
  if (isVotingOption(id)) return id;
  if (typeof id !== 'string' || id.length > 90) return null;
  try {
    const canonical = snapshotDrepAlias(id);
    const { prefix, words } = bech32.decode(canonical);
    const bytes = bech32.fromWords(words);
    if (
      prefix === 'drep' &&
      bytes.length === 29 &&
      (bytes[0] === 0x22 || bytes[0] === 0x23)
    ) {
      return bech32.encode(prefix, words);
    }
  } catch {
    // Unsupported IDs never reach the gateway.
  }
  return null;
}

function matchesDetail(id: string, detail: Detail) {
  if (
    profileCredential(detail.drep_id) !== id ||
    (detail.active && detail.retired)
  )
    return false;
  if (isVotingOption(id))
    return !detail.has_script && (detail.hex === '' || detail.hex === null);
  const { words } = bech32.decode(id);
  const hex = Buffer.from(bech32.fromWords(words)).toString('hex');
  return (
    detail.has_script === hex.startsWith('23') &&
    (detail.hex === hex || detail.hex === hex.slice(2))
  );
}

function responseStatus(error: unknown) {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

async function loadMetadata(
  chain: BlockfrostService,
  id: string,
  signal: AbortSignal,
): Promise<Metadata> {
  try {
    const response = anchorSchema.safeParse(
      await chain.readGatewayDrepProfile(id, 'metadata', signal),
    );
    if (!response.success || profileCredential(response.data.drep_id) !== id)
      return { status: 'unavailable' };
    const { url, hash, json_metadata, error } = response.data;
    const anchor = { url, hash };
    if (error?.code === 'HASH_MISMATCH' || error?.code === 'DECODE_ERROR')
      return { status: 'invalid', anchor };
    if (error || json_metadata == null)
      return { status: 'unavailable', anchor };
    const document = documentSchema.safeParse(json_metadata);
    if (
      !document.success ||
      Buffer.byteLength(JSON.stringify(document.data)) > METADATA_MAX_BYTES
    )
      return { status: 'invalid', anchor };
    return { status: 'loaded', anchor, document: document.data };
  } catch (error) {
    if (responseStatus(error) === 404) return { status: 'missing' };
    if (responseStatus(error) === 422) return { status: 'invalid' };
    return { status: 'unavailable' };
  }
}

async function loadProfile(
  chain: BlockfrostService,
  id: string,
): Promise<Profile> {
  const signal = AbortSignal.timeout(profileTimeoutMs);
  try {
    // Both reads share one deadline, so run them together: a slow detail read
    // must not leave the metadata read without time. loadMetadata never rejects.
    const detailRead = chain.readGatewayDrepProfile(id, 'detail', signal);
    const metadata: Promise<Metadata> = isVotingOption(id)
      ? Promise.resolve({ status: 'none' })
      : loadMetadata(chain, id, signal);
    const detail = detailSchema.safeParse(await detailRead);
    if (!detail.success || !matchesDetail(id, detail.data))
      return { status: 'unavailable' };
    return { status: 'found', detail: detail.data, metadata: await metadata };
  } catch (error) {
    return {
      status: responseStatus(error) === 404 ? 'not-found' : 'unavailable',
    };
  }
}

/**
 * A DRep's on-chain profile, read from the Cardano gateway.
 *
 * There is deliberately no app-side load budget or concurrency cap here: the
 * gateway enforces its own per-route budgets, and a local cap only turned
 * ordinary traffic into 503s for every uncached DRep page.
 */
export function gatewayDrepProfile(
  chain: BlockfrostService,
  voterId: string,
): Promise<Profile> {
  const id = profileCredential(voterId);
  if (!id) return Promise.resolve({ status: 'not-found' });
  let cache = caches.get(chain);
  if (!cache) {
    cache = { entries: new Map(), inFlight: new Map() };
    caches.set(chain, cache);
  }
  const cached = cache.entries.get(id);
  if (cached && Date.now() < cached.expiresAt) return cached.result;
  const pending = cache.inFlight.get(id);
  if (pending !== undefined) return pending;

  const result = loadProfile(chain, id);
  cache.inFlight.set(id, result);
  const current = cache;
  // Settle on rejection too, or the in-flight entry would be held for good.
  const settle = (profile?: Profile) => {
    current.inFlight.delete(id);
    const complete =
      profile?.status === 'found' && profile.metadata.status !== 'unavailable';
    // Re-insert so the map stays ordered oldest first, then evict from the front.
    current.entries.delete(id);
    current.entries.set(id, {
      expiresAt: Date.now() + (complete ? profileCacheMs : retryCacheMs),
      result,
    });
    while (current.entries.size > maxCachedProfiles) {
      const oldest = current.entries.keys().next().value as string;
      current.entries.delete(oldest);
    }
  };
  void result.then(settle, () => settle());
  return result;
}

const recoveredCacheMs = 5 * 60_000;
const failedRecoveryMs = 60_000;
const maxRecovered = 64;
type Recovery = { expiresAt: number; result: Promise<Metadata> };
const recoveries = new WeakMap<object, Map<string, Recovery>>();
const ipfsAnchor =
  /^(?:ipfs:\/\/|https:\/\/ipfs\.io\/ipfs\/)(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})(\/[^?#]*)?$/;

/** The `ipfs://` form of an IPFS anchor, which is read from our own gateway. */
function ipfsUrl(url: string): string | null {
  const match = ipfsAnchor.exec(url);
  return match ? `ipfs://${match[1]}${match[2] ?? ''}` : null;
}

async function readAnchor(
  anchor: Anchor,
  url: string,
  fetcher: Pick<MetadataFetcher, 'fetch'>,
): Promise<Metadata> {
  let bytes: Buffer;
  try {
    bytes = await fetcher.fetch(url, profileTimeoutMs);
  } catch {
    return { status: 'unavailable', anchor };
  }
  if (blake2bHex(bytes, undefined, 32) !== anchor.hash)
    return { status: 'invalid', anchor };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const document = documentSchema.parse(JSON.parse(text));
    return { status: 'loaded', anchor, document };
  } catch {
    return { status: 'invalid', anchor };
  }
}

/** Reads an IPFS document the gateway could not load, and checks its hash. */
export function recoverAnchor(
  anchor: Anchor,
  fetcher: Pick<MetadataFetcher, 'fetch'>,
): Promise<Metadata> {
  const url = ipfsUrl(anchor.url);
  if (!url) return Promise.resolve({ status: 'unavailable', anchor });
  let cache = recoveries.get(fetcher);
  if (!cache) {
    cache = new Map();
    recoveries.set(fetcher, cache);
  }
  const key = `${anchor.hash} ${anchor.url}`;
  const cached = cache.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.result;
  const entry: Recovery = {
    expiresAt: Date.now() + recoveredCacheMs,
    result: readAnchor(anchor, url, fetcher),
  };
  void entry.result.then(({ status }) => {
    if (status === 'unavailable')
      entry.expiresAt = Date.now() + failedRecoveryMs;
  });
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > maxRecovered)
    cache.delete(cache.keys().next().value as string);
  return entry.result;
}

export function recoverGatewayDrepMetadata(
  { metadata }: Pick<FoundProfile, 'metadata'>,
  fetcher: Pick<MetadataFetcher, 'fetch'>,
): Promise<Metadata> {
  return metadata.status === 'unavailable' && metadata.anchor
    ? recoverAnchor(metadata.anchor, fetcher)
    : Promise.resolve(metadata);
}

export type ResolvedMetadata = {
  metadata: Metadata;
  unverifiedName: string | null;
};

/** Recovers what the gateway could not load; a changed document yields its name only. */
export async function resolveDrepMetadata(
  source: Metadata,
  fetcher: Pick<MetadataFetcher, 'fetch'>,
): Promise<ResolvedMetadata> {
  const metadata = await recoverGatewayDrepMetadata(
    { metadata: source },
    fetcher,
  );
  const url = metadata.status === 'invalid' ? metadata.anchor?.url : undefined;
  return {
    metadata,
    unverifiedName: url
      ? await unverifiedDrepName(fetcher, ipfsUrl(url) ?? url)
      : null,
  };
}

const listedSchema = z.object({
  url: z.string().min(1),
  hash: anchorSchema.shape.hash,
  error: z.object({ code: z.string() }).nullish(),
});

/** A directory row's metadata when its document is missing; null when it needs no recovery. */
export function unloadedDrepMetadata(listed: unknown): Metadata | null {
  const row = listedSchema.safeParse(listed);
  if (!row.success) return null;
  const { url, hash, error } = row.data;
  const changed =
    error?.code === 'HASH_MISMATCH' || error?.code === 'DECODE_ERROR';
  if (!error && (listed as { json_metadata?: unknown }).json_metadata != null)
    return null;
  return {
    status: changed ? 'invalid' : 'unavailable',
    anchor: { url, hash },
  };
}

export function publicGatewayMetadata(source: Metadata) {
  if (source.status === 'loaded')
    return { ...source.anchor, json_metadata: source.document };
  // Keep the anchor of a malformed document so its source stays linkable.
  if (source.status === 'invalid')
    return source.anchor ? { ...source.anchor, json_metadata: null } : null;
  if (source.status !== 'unavailable' && source.status !== 'missing')
    return null;
  const anchor = source.status === 'unavailable' ? source.anchor : undefined;
  return anchor ? { ...anchor, json_metadata: null } : null;
}

const indexedProfileSchema = z.looseObject({ view: z.string() });

export function publicGatewayProfile(profile: FoundProfile, indexed?: unknown) {
  const { detail } = profile;
  // Never attach claims or stake to another credential, even when raw hashes match.
  const localResult = indexedProfileSchema.safeParse(indexed);
  const local =
    localResult.success &&
    profileCredential(localResult.data.view) ===
      profileCredential(detail.drep_id)
      ? localResult.data
      : undefined;
  const metadata = publicGatewayMetadata(profile.metadata);
  let type = detail.has_script ? 'scripted' : 'drep';
  if (isVotingOption(detail.drep_id)) type = 'voting_option';
  return {
    deposit: null,
    active_until: null,
    is_registered_as_sole_voter: false,
    stake_address: null,
    reg_address: null,
    live_stake: null,
    delegation_vote_count: null,
    governance_vote_count: null,
    ...local,
    // Keep the existing canonical URL for an indexed alias.
    view: local?.view ?? detail.drep_id,
    chain_id: detail.hex,
    has_script: detail.has_script,
    active: detail.active,
    retired: detail.retired,
    type,
    voting_power: formatLovelaceAsAda(BigInt(detail.amount)),
    epoch_no: null,
    metadata,
    metadata_url: metadata?.url || null,
    metadata_status: profile.metadata.status,
    ...drepProfileFields(metadata?.json_metadata),
  };
}
