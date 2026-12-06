import { bech32 } from 'bech32';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { drepProfileFields } from '../common/drep-profile-fields';
import { METADATA_MAX_BYTES } from '../common/metadata-limits';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import {
  formatLovelaceAsAda,
  isVotingOption,
} from '../governance/drep-stake.util';

const profileTimeoutMs = 2_500;
const maxCachedProfiles = 64;
const maxConcurrentProfiles = 4;
// Anonymous profile loads use the same daily budget as wallet and indexer reads.
const maxProfileLoadsPerHour = 300;
const hourMs = 60 * 60_000;
const profileCacheMs = 60_000;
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
type Metadata =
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
  entries: Map<string, Entry>;
  active: number;
  hour: number;
  loads: number;
};
const caches = new WeakMap<BlockfrostService, Cache>();

function profileCredential(id: string): string | null {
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
    // Unsupported IDs must not spend the shared gateway budget.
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

/** Undefined means the public read is still in legacy/indexed mode. */
export function gatewayDrepProfile(
  chain: BlockfrostService,
  voterId: string,
): Promise<Profile> | undefined {
  if (!chain.gatewayDrepProfileEnabled) return undefined;
  const id = profileCredential(voterId);
  if (!id) return Promise.resolve({ status: 'not-found' });
  const now = Date.now();
  const hour = Math.floor(now / hourMs);
  let cache = caches.get(chain);
  if (!cache) {
    cache = { entries: new Map(), active: 0, hour, loads: 0 };
    caches.set(chain, cache);
  }
  const existing = cache.entries.get(id);
  if (existing && now < existing.expiresAt) return existing.result;
  if (cache.hour !== hour) {
    cache.hour = hour;
    cache.loads = 0;
  }
  if (
    cache.active >= maxConcurrentProfiles ||
    cache.loads >= maxProfileLoadsPerHour
  ) {
    return Promise.resolve({ status: 'unavailable' });
  }
  cache.entries.delete(id);
  if (cache.entries.size >= maxCachedProfiles) {
    for (const [key, entry] of cache.entries) {
      if (entry.expiresAt !== Infinity) {
        cache.entries.delete(key);
        break;
      }
    }
  }
  cache.active++;
  cache.loads++;
  const entry = { expiresAt: Infinity, result: loadProfile(chain, id) };
  cache.entries.set(id, entry);
  const current = cache;
  // Settle on rejection too, or the slot and entry would be held for good.
  const settle = (profile?: Profile) => {
    current.active--;
    const complete =
      profile?.status === 'found' && profile.metadata.status !== 'unavailable';
    entry.expiresAt = Date.now() + (complete ? profileCacheMs : retryCacheMs);
  };
  void entry.result.then(settle, () => settle());
  return entry.result;
}

const indexedMetadataSchema = z.looseObject({
  url: z.string().nullish(),
  hash: z.string().nullish(),
  json_metadata: z.unknown(),
});

export function publicGatewayMetadata(source: Metadata, indexed?: unknown) {
  if (source.status === 'loaded')
    return { ...source.anchor, json_metadata: source.document };
  // Keep the anchor of a malformed document so its source stays linkable.
  if (source.status === 'invalid')
    return source.anchor ? { ...source.anchor, json_metadata: null } : null;
  if (source.status !== 'unavailable' && source.status !== 'missing')
    return null;
  // v0 can answer via an upstream. A 404 alone cannot disprove a known anchor.
  const anchor = source.status === 'unavailable' ? source.anchor : undefined;
  const local = indexedMetadataSchema.safeParse(indexed);
  if (local.success && (!anchor || anchor.hash === local.data.hash)) {
    return { ...local.data, ...anchor };
  }
  return anchor ? { ...anchor, json_metadata: null } : null;
}

const indexedProfileSchema = z.looseObject({
  view: z.string(),
  metadata: z.unknown(),
});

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
  const metadata = publicGatewayMetadata(profile.metadata, local?.metadata);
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
    ...drepProfileFields(metadata?.json_metadata),
  };
}
