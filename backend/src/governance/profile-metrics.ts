import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { DRepProfileMetrics } from 'src/common/profile-api.types';
import {
  getVotingPower,
  OUTLOOK_STAKE_SQL,
  type StakeSnapshotRow,
} from 'src/miscellaneous/governance-outlook';
import {
  isVotingOption,
  lovelaceAsAdaOrNull,
  VOTING_OPTION_IDS,
} from './drep-stake.util';

export const PROFILE_PREVIOUS_POWER_SQL = `
  SELECT amount_lovelace::text FROM drep_epoch_stake
   WHERE drep_id = ANY($1::text[]) AND epoch_no = $2::integer
   ORDER BY snapshotted_at DESC, drep_id LIMIT 1`;
export const PROFILE_TOTAL_DELEGATORS_SQL = `
  SELECT COUNT(DISTINCT stake_address)::text AS count FROM drep_delegators`;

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

async function loadNetworkTotals(db: DataSource): Promise<NetworkTotals> {
  const [power, delegators] = await Promise.allSettled([
    db.query<StakeSnapshotRow[]>(OUTLOOK_STAKE_SQL, [[...VOTING_OPTION_IDS]]),
    db.query<Array<{ count: string }>>(PROFILE_TOTAL_DELEGATORS_SQL),
  ]);
  const totals: NetworkTotals = {};
  // A malformed or missing amount makes the total unknown, not a smaller total.
  if (
    power.status === 'fulfilled' &&
    power.value.length &&
    power.value.every(
      (row) => lovelaceAsAdaOrNull(row.amount_lovelace) !== null,
    )
  ) {
    totals.total_voting_power = getVotingPower(power.value).total;
  }
  if (
    delegators.status === 'fulfilled' &&
    typeof delegators.value[0]?.count === 'string'
  ) {
    totals.total_delegators = Number(delegators.value[0].count);
  }
  return totals;
}

function networkTotals(db: DataSource): Promise<NetworkTotals> {
  return cached(
    totalsCache,
    () => loadNetworkTotals(db),
    (totals) =>
      totals.total_voting_power !== undefined &&
      totals.total_delegators !== undefined,
    (entry) => (totalsCache = entry),
  );
}

/** Test hook: forget the shared epoch and network totals. */
export function resetProfileMetricsCache() {
  epochCache = undefined;
  totalsCache = undefined;
}

export async function getProfileMetrics(
  db: DataSource,
  chain: BlockfrostService,
  ids: string[],
  retired = false,
): Promise<DRepProfileMetrics> {
  const epoch = await cachedChainEpoch(chain);
  let treasuryReason: DRepProfileMetrics['treasury']['reason'] =
    'historical_votes_unavailable';
  if (retired) treasuryReason = 'retired';
  if (ids.some(isVotingOption)) treasuryReason = 'automatic_option';
  const previousEpoch = epoch !== null && epoch > 0 ? epoch - 1 : null;
  const [totals, previous] = await Promise.all([
    networkTotals(db),
    previousEpoch === null
      ? Promise.resolve(null)
      : db
          .query<Array<{ amount_lovelace: string }>>(
            PROFILE_PREVIOUS_POWER_SQL,
            [ids, previousEpoch],
          )
          .then(
            (rows) => lovelaceAsAdaOrNull(rows[0]?.amount_lovelace),
            () => null,
          ),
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
