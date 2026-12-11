import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { DRepProfileMetrics } from 'src/common/profile-api.types';
import { isVotingOption, lovelaceAsAdaOrNull } from './drep-stake.util';
import { getStandaloneDRepFigures } from './pinned-drep-directory';

/** The chain epoch from the gateway tip, checked against the configured network. */
async function loadChainEpoch(
  chain: BlockfrostService,
): Promise<number | null> {
  const network = process.env.CARDANO_NETWORK;
  if (network !== 'preview' && network !== 'mainnet')
    throw new Error('CARDANO_NETWORK must be preview or mainnet');
  const tip = await chain.readGatewayGovernance<{ network?: unknown }>('tip');
  if (tip.data.network !== network)
    throw new Error(
      `Governance tip network ${JSON.stringify(tip.data.network) ?? 'missing'} is not ${network}`,
    );
  const epoch: unknown = tip.epoch;
  return typeof epoch === 'number' && Number.isSafeInteger(epoch) && epoch >= 0
    ? epoch
    : null;
}

/** Network-wide figures and the chain epoch change slowly; every profile view shares them. */
export const PROFILE_SHARED_CACHE_MS = 60_000;
type NetworkTotals = { total_voting_power?: number; total_delegators?: number };
type Cached<T> = { value: Promise<T>; expiresAt: number };
let epochCache: Cached<number | null> | undefined;
let totalsCache: Cached<NetworkTotals> | undefined;

/** Coalesces concurrent loads and caches only complete results. */
function cached<T>(
  entry: Cached<T> | undefined,
  load: () => Promise<T>,
  complete: (value: T) => boolean,
  store: (entry: Cached<T> | undefined) => void,
): Promise<T> {
  if (entry && Date.now() < entry.expiresAt) return entry.value;
  const next: Cached<T> = { value: load(), expiresAt: Infinity };
  store(next);
  void next.value.then(
    (value) => {
      if (complete(value))
        next.expiresAt = Date.now() + PROFILE_SHARED_CACHE_MS;
      else store(undefined);
    },
    () => store(undefined),
  );
  return next.value;
}

/** A failed tip read is held this long, so an outage costs one gateway call per window. */
export const FAILED_TIP_MS = 15_000;

function holdFailedTip() {
  if (!epochCache || Date.now() >= epochCache.expiresAt)
    epochCache = {
      value: Promise.resolve(null),
      expiresAt: Date.now() + FAILED_TIP_MS,
    };
}

/**
 * The shared chain epoch: one in-flight tip read, a good answer kept for a
 * minute and a failure held for FAILED_TIP_MS. Null when the tip is unavailable.
 */
export async function cachedChainEpoch(
  chain: BlockfrostService,
  onError?: (error: unknown) => void,
): Promise<number | null> {
  try {
    const epoch = await cached(
      epochCache,
      () => loadChainEpoch(chain),
      (value) => value !== null,
      (entry) => (epochCache = entry),
    );
    if (epoch === null) holdFailedTip();
    return epoch;
  } catch (error) {
    holdFailedTip();
    onError?.(error);
    return null;
  }
}

async function loadNetworkTotals(
  chain: BlockfrostService,
): Promise<NetworkTotals> {
  try {
    const figures = await getStandaloneDRepFigures(chain);
    return {
      total_voting_power: figures.totalVotingPower,
      total_delegators: figures.totalRegisteredStakeAddresses,
    };
  } catch {
    return {};
  }
}

function networkTotals(chain: BlockfrostService): Promise<NetworkTotals> {
  return cached(
    totalsCache,
    () => loadNetworkTotals(chain),
    (totals) =>
      totals.total_voting_power !== undefined &&
      totals.total_delegators !== undefined,
    (entry) => (totalsCache = entry),
  );
}

/** One DRep's power in one past epoch; missing history stays unknown, never zero. */
async function epochPower(
  chain: BlockfrostService,
  drepId: string,
  epoch: number,
): Promise<number | null> {
  try {
    const answer = await chain.readGatewayGovernance<unknown>(
      `dreps/${drepId}/history`,
      { from: epoch, to: epoch },
    );
    const row = Array.isArray(answer.data)
      ? (answer.data as Array<{ epoch?: unknown; amount?: unknown }>).find(
          (item) => item?.epoch === epoch,
        )
      : undefined;
    return lovelaceAsAdaOrNull(row?.amount);
  } catch {
    return null;
  }
}

/** Test hook: forget the shared epoch and network totals. */
export function resetProfileMetricsCache() {
  epochCache = undefined;
  totalsCache = undefined;
}

export async function getProfileMetrics(
  chain: BlockfrostService,
  drepId: string,
  retired = false,
): Promise<DRepProfileMetrics> {
  const epoch = await cachedChainEpoch(chain);
  let treasuryReason: DRepProfileMetrics['treasury']['reason'] =
    'historical_votes_unavailable';
  if (retired) treasuryReason = 'retired';
  if (isVotingOption(drepId)) treasuryReason = 'automatic_option';
  const previousEpoch = epoch !== null && epoch > 0 ? epoch - 1 : null;
  const [totals, previous] = await Promise.all([
    networkTotals(chain),
    previousEpoch === null
      ? Promise.resolve(null)
      : epochPower(chain, drepId, previousEpoch),
  ]);
  return {
    current_epoch: epoch,
    ...totals,
    previous_epoch: {
      epoch: previousEpoch,
      ...(previous === null ? {} : { voting_power: previous }),
    },
    treasury: { totals: null, reason: treasuryReason },
  };
}
