import { liveStakeAmount } from './gateway-live-stake';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../action-surveys/shared/gateway-governance';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import type { Metrics } from '../common/types';
import { isVotingOption, sumLovelaceAsAda } from './drep-stake.util';
import {
  gatewayConcentration,
  gatewayShare as share,
} from './gateway-concentration';
import { gatewayFailureReason } from '../../action-surveys/shared/gateway-failure';
import {
  gatewayPagination,
  matchesNumberedPage,
} from './gateway-numbered-page';

export const DREP_DIRECTORY_PAGE_SIZE = 100;

/** The directory reads of either app's gateway client. Caches and holds are kept per object. */
export type DirectoryGateway = Pick<
  BlockfrostService,
  'readGatewayGovernance'
> & {
  readonly gatewayDrepDirectorySnapshotNetwork: 'preview' | 'mainnet' | null;
};

const readTimeoutMs = 3_500;
const cacheMs = 5 * 60_000;
// After a failed page read, new reads wait this long before trying the gateway
// again; saved pages keep serving meanwhile. It only spaces out retries, so it
// is kept short: a 60s hold turned one slow read into a minute-long outage.
const retryMs = 5_000;
const route = 'drep-directory';
const logger = new Logger('PinnedDRepDirectory');

const gatewayDrepRow = z.object({
  drep_id: z
    .string()
    .regex(
      /^drep(?:_script)?1[a-z0-9]{1,80}$|^drep_always_(?:abstain|no_confidence)$/,
    ),
  hex: z.string().regex(/^(?:[a-f\d]{56}|2[23][a-f\d]{56})?$/),
  has_script: z.boolean(),
  amount: z.string().regex(/^\d{1,20}$/),
  retired: z.boolean(),
  metadata: z
    .object({
      url: z.string().min(1),
      hash: z.string().regex(/^[a-f\d]{64}$/),
      json_metadata: z.unknown(),
      error: z.unknown().optional(),
    })
    .nullable(),
});
const count = z.number().int().nonnegative();
const amount = z
  .string()
  .refine(
    (value) =>
      /^\d{1,17}$/.test(value) && BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE,
  );
const token = z.string().regex(/^[A-Za-z0-9._~-]{1,1024}$/);
const capture = z.object({
  source: z.literal('dbsync'),
  network: z.enum(['preview', 'mainnet']),
  block_hash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  snapshot: token,
  epoch: count,
  voting_power_epoch: count.nullable(),
  slot: count,
  block_height: count.nullable(),
  updated_at: z.iso.datetime({ offset: true }),
});
// DirectoryRow permits null credential fields. Only derive them from the
// canonical ID (never default an unknown script credential to a key).
const pinnedRow = z.preprocess(
  (value) => {
    if (
      !value ||
      typeof value !== 'object' ||
      !('drep_id' in value) ||
      typeof value.drep_id !== 'string'
    )
      return value;
    const row = value as Record<string, unknown>;
    if (row.hex !== null && row.has_script !== null) return value;
    try {
      const hex = isVotingOption(value.drep_id)
        ? ''
        : Buffer.from(
            bech32.fromWords(bech32.decode(value.drep_id).words),
          ).toString('hex');
      return {
        ...row,
        hex: row.hex === null ? hex : row.hex,
        has_script:
          row.has_script === null ? hex.startsWith('23') : row.has_script,
      };
    } catch {
      return value;
    }
  },
  gatewayDrepRow.extend({
    amount,
    registered: z.boolean(),
    active: z.boolean(),
    voted_actions: count,
    delegating_addresses: count,
    live_stake: liveStakeAmount.optional(),
  }),
);
const numberedPage = capture.extend({
  freshness: z.enum(['current', 'stale']).optional(),
  data: z.array(pinnedRow).max(DREP_DIRECTORY_PAGE_SIZE),
  pagination: gatewayPagination,
});
const singleRow = capture.extend({
  freshness: z.enum(['current', 'stale']).optional(),
  data: z.array(pinnedRow).max(1),
});
const figures = capture.extend({
  freshness: z.enum(['current', 'stale']),
  data: z.object({
    registered_dreps: count,
    active_dreps: count,
    delegating_addresses: count,
    voting_power: z.object({
      delegated_to_dreps: amount,
      always_abstain: amount,
      always_no_confidence: amount,
      total: amount,
    }),
    voting_power_concentration: gatewayConcentration,
    drep_turnout: z.object({
      percentage: share.nullable(),
      action_count: count,
      window_epochs: z.literal(6),
      denominator: z.enum(['epoch_snapshot', 'mixed', 'unavailable']),
      historical_action_count: count,
      vote_count: count,
      stored_power_vote_count: count,
      missing_power_vote_count: count,
    }),
  }),
});

type Row = z.infer<typeof pinnedRow>;
export type PinnedDRepRow = Row;
type DirectoryFigures = Pick<
  Metrics,
  | 'totalRegisteredDReps'
  | 'totalActiveDReps'
  | 'totalRegisteredStakeAddresses'
  | 'totalVotingPower'
  | 'votingPower'
  | 'votingPowerConcentration'
  | 'drepTurnout'
  | 'epoch'
  | 'chainEpoch'
  | 'updatedAt'
  | 'gatewayStale'
>;
type Cached<T> = {
  value?: T;
  expiresAt: number;
  inFlight?: Promise<T>;
};
/** The public 503 text; failure reasons stay in the server log. */
export const DIRECTORY_UNAVAILABLE = 'The DRep directory is unavailable.';
const figuresCache = new WeakMap<DirectoryGateway, Cached<DirectoryFigures>>();

/**
 * Five-minute cache per backend process with a one-minute retry after a
 * failure. The last good value keeps serving while it refreshes; with none, the
 * read is unavailable.
 */
async function cachedRead<T>(
  entries: WeakMap<DirectoryGateway, Cached<T>>,
  gateway: DirectoryGateway,
  load: () => Promise<T>,
  unavailable: (reason: string) => string,
  publicMessage: string,
): Promise<T> {
  let entry = entries.get(gateway);
  if (!entry) {
    entry = { expiresAt: 0 };
    entries.set(gateway, entry);
  }
  if (Date.now() < entry.expiresAt) {
    if (entry.value) return entry.value;
    throw new ServiceUnavailableException(publicMessage);
  }
  const current = entry;
  current.inFlight ??= load()
    .then((value) => {
      current.value = value;
      current.expiresAt = Date.now() + cacheMs;
      return value;
    })
    .catch((error: unknown) => {
      current.expiresAt = Date.now() + retryMs;
      // The reason can name internal hosts: log it, never send it to the client.
      logger.warn(unavailable(gatewayFailureReason(error)));
      if (current.value) return current.value;
      throw new ServiceUnavailableException(publicMessage);
    })
    .finally(() => {
      current.inFlight = undefined;
    });
  return current.value ?? current.inFlight;
}

/** A legacy bare hash needs its stored credential type to join a CIP-129 row. */
export function pinnedDirectoryKey({
  drepId,
  hex,
  hasScript,
}: {
  drepId: string;
  hex: string;
  hasScript: boolean;
}) {
  if (isVotingOption(drepId) || !/^(?:2[23])?[a-f0-9]{56}$/i.test(hex))
    return drepId;
  const header = hasScript ? '23' : '22';
  return bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`${header}${hex.slice(-56)}`, 'hex')),
  );
}

function presentFigures(value: z.infer<typeof figures>): DirectoryFigures {
  const data = value.data;
  const power = data.voting_power;
  const turnout = data.drep_turnout;
  if (
    BigInt(power.total) !==
      BigInt(power.delegated_to_dreps) +
        BigInt(power.always_abstain) +
        BigInt(power.always_no_confidence) ||
    data.active_dreps > data.registered_dreps ||
    turnout.historical_action_count > turnout.action_count ||
    turnout.missing_power_vote_count + turnout.stored_power_vote_count >
      turnout.vote_count
  )
    throw new Error('Inconsistent gateway directory figures');
  return {
    totalRegisteredDReps: data.registered_dreps,
    totalActiveDReps: data.active_dreps,
    totalRegisteredStakeAddresses: data.delegating_addresses,
    totalVotingPower: sumLovelaceAsAda([power.total]),
    votingPower: {
      delegatedToDReps: sumLovelaceAsAda([power.delegated_to_dreps]),
      alwaysAbstain: sumLovelaceAsAda([power.always_abstain]),
      alwaysNoConfidence: sumLovelaceAsAda([power.always_no_confidence]),
      total: sumLovelaceAsAda([power.total]),
    },
    votingPowerConcentration: data.voting_power_concentration,
    drepTurnout: {
      percentage: turnout.percentage,
      actionCount: turnout.action_count,
      windowEpochs: turnout.window_epochs,
      denominator: turnout.denominator,
      voteCount: turnout.vote_count,
      storedPowerVoteCount: turnout.stored_power_vote_count,
      missingPowerVoteCount: turnout.missing_power_vote_count,
    },
    epoch: value.voting_power_epoch,
    chainEpoch: value.epoch,
    updatedAt: new Date(value.updated_at).toISOString(),
    gatewayStale: value.freshness === 'stale',
  };
}

function validateRows(rows: Row[]) {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = pinnedDirectoryKey({
      drepId: row.drep_id,
      hex: row.hex,
      hasScript: row.has_script,
    });
    const validHex = isVotingOption(id)
      ? row.hex === '' && !row.has_script
      : row.hex.length === 58 &&
        row.hex.startsWith(row.has_script ? '23' : '22');
    if (
      ids.has(id) ||
      row.drep_id !== id ||
      !validHex ||
      (row.active && !row.registered) ||
      (row.retired && row.registered)
    ) {
      throw new Error('Invalid or duplicate gateway directory credential');
    }
    ids.add(id);
  }
}

export type PinnedPageQuery = {
  snapshot?: string;
  page: number;
  limit: number;
  registration: 'registered' | 'registered_or_retired';
  status?: 'active' | 'inactive';
  credential?: 'script';
  sort?: 'live_stake';
  order?: 'asc' | 'desc';
};

function directoryPairOrdered(
  prior: PinnedDRepRow,
  row: PinnedDRepRow,
  query: PinnedPageQuery,
): boolean {
  const byLiveStake = query.sort === 'live_stake';
  const a = byLiveStake ? prior.live_stake?.lovelace : prior.amount;
  const b = byLiveStake ? row.live_stake?.lovelace : row.amount;
  if (a === undefined && b !== undefined) return false;
  if (a !== undefined && b === undefined) return true;
  if (a === undefined || b === undefined || BigInt(a) === BigInt(b))
    return prior.drep_id <= row.drep_id;
  if (byLiveStake && query.order === 'asc') return BigInt(a) < BigInt(b);
  return BigInt(a) > BigInt(b);
}

type DirectoryPage = {
  snapshot: string;
  rows: PinnedDRepRow[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
  freshness: {
    epoch: number;
    chainEpoch: number;
    updatedAt: string;
    gatewayStale: boolean;
  };
};
const maxSavedPages = 32;
const savedPageMs = 15 * 60_000;
const savedPages = new WeakMap<
  DirectoryGateway,
  Map<string, { value: DirectoryPage; expiresAt: number }>
>();
class RegistrationMismatch extends Error {}

const registrationBackoff = new WeakMap<
  DirectoryGateway,
  Partial<Record<PinnedPageQuery['registration'], number>>
>();
const pageBackoff = new WeakMap<DirectoryGateway, number>();

/**
 * A failure falls back only to the same validated numbered page, saved within
 * savedPageMs. A gateway 4xx other than 429 is not hidden by a saved page.
 */
export async function getPinnedDRepPage(
  gateway: DirectoryGateway,
  query: PinnedPageQuery,
) {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  if (!network) return null;
  const key = JSON.stringify([
    network,
    query.page,
    query.limit,
    query.registration,
    query.status,
    query.credential,
    query.sort,
    query.order,
    query.snapshot,
  ]);
  let pages = savedPages.get(gateway);
  if (!pages) {
    pages = new Map();
    savedPages.set(gateway, pages);
  }
  const getLastGood = () => {
    const saved = pages.get(key);
    if (saved && Date.now() < saved.expiresAt)
      return {
        ...saved.value,
        freshness: { ...saved.value.freshness, gatewayStale: true },
      };
    pages.delete(key);
    throw new ServiceUnavailableException(DIRECTORY_UNAVAILABLE);
  };
  const now = Date.now();
  const blockedUntil = registrationBackoff.get(gateway)?.[query.registration];
  const backoffUntil = pageBackoff.get(gateway);
  // While held, serve any page saved for this exact query. A key whose read
  // was rejected with a 4xx had its saved page dropped, so it stays a 503.
  if (
    (blockedUntil && now < blockedUntil) ||
    (backoffUntil && now < backoffUntil)
  )
    return getLastGood();
  try {
    const value = numberedPage.parse(
      await gateway.readGatewayGovernance(
        route,
        query,
        AbortSignal.timeout(readTimeoutMs),
      ),
    );
    const { page, limit, total, total_pages } = value.pagination;
    if (
      (query.snapshot !== undefined && value.snapshot !== query.snapshot) ||
      value.network !== network ||
      value.voting_power_epoch > value.epoch ||
      !matchesNumberedPage(value.pagination, query, value.data.length)
    )
      throw new Error('Inconsistent gateway directory page');
    validateRows(value.data);
    for (const [index, row] of value.data.entries()) {
      const prior = value.data[index - 1];
      const ordered = !prior || directoryPairOrdered(prior, row, query);
      if (
        isVotingOption(row.drep_id) ||
        !(
          row.registered ||
          (query.registration === 'registered_or_retired' && row.retired)
        )
      )
        throw new RegistrationMismatch('Unexpected directory registration');
      if (
        (query.status && row.active !== (query.status === 'active')) ||
        (query.credential === 'script' && !row.has_script) ||
        !ordered
      )
        throw new Error('Unexpected filter or order in gateway directory page');
    }
    const result: DirectoryPage = {
      snapshot: value.snapshot,
      rows: value.data,
      pagination: { page, perPage: limit, total, totalPages: total_pages },
      freshness: {
        epoch: value.voting_power_epoch,
        chainEpoch: value.epoch,
        updatedAt: new Date(value.updated_at).toISOString(),
        gatewayStale: value.freshness === 'stale',
      },
    };
    pages.delete(key);
    pages.set(key, { value: result, expiresAt: Date.now() + savedPageMs });
    if (pages.size > maxSavedPages) {
      const oldest = pages.keys().next();
      if (!oldest.done) pages.delete(oldest.value);
    }
    return result;
  } catch (error) {
    logger.warn(
      `Pinned DRep page unavailable (${gatewayFailureReason(error)})`,
    );
    const transient =
      (error instanceof GatewayGovernanceUnavailable &&
        (error.status === null ||
          error.status === 429 ||
          error.status >= 500)) ||
      (error instanceof Error && error.name === 'TimeoutError');
    // The gateway refused this exact request (auth, route or a withdrawn
    // capture). A saved page would mask that, so it is dropped, not served.
    const rejected =
      error instanceof GatewayGovernanceUnavailable && !transient;
    if (rejected) pages.delete(key);
    const until = Date.now() + retryMs;
    // A rejected capture does not imply the live directory is unavailable.
    if (query.snapshot === undefined || transient) {
      if (error instanceof RegistrationMismatch) {
        registrationBackoff.set(gateway, {
          ...registrationBackoff.get(gateway),
          [query.registration]: until,
        });
      } else {
        pageBackoff.set(gateway, until);
      }
    }
    // Timeouts, 5xx, 429 and pages that failed validation fall back to the
    // page last validated for this exact query, if one was saved recently.
    return getLastGood();
  }
}

/**
 * One DRep's directory row by its CIP-129 ID, or null when the chain has no such
 * credential. Any failed or inconsistent read throws.
 */
export async function getPinnedDRep(gateway: DirectoryGateway, id: string) {
  const { data, network, epoch, updated_at } = singleRow.parse(
    await gateway.readGatewayGovernance(
      route,
      { drep: id },
      AbortSignal.timeout(readTimeoutMs),
    ),
  );
  validateRows(data);
  const [row] = data;
  if (
    network !== gateway.gatewayDrepDirectorySnapshotNetwork ||
    (row && row.drep_id !== id)
  )
    throw new Error('Inconsistent gateway directory row');
  if (!row) return null;
  return {
    row,
    chainEpoch: epoch,
    updatedAt: new Date(updated_at).toISOString(),
  };
}

async function loadFigures(
  gateway: DirectoryGateway,
  network: 'preview' | 'mainnet',
): Promise<DirectoryFigures> {
  const parsed = figures.parse(
    await gateway.readGatewayGovernance(
      `${route}/figures`,
      {},
      AbortSignal.timeout(readTimeoutMs),
    ),
  );
  if (parsed.network !== network || parsed.voting_power_epoch > parsed.epoch)
    throw new Error('Inconsistent gateway directory figures capture');
  return presentFigures(parsed);
}

export async function getStandaloneDRepFigures(
  gateway: DirectoryGateway,
): Promise<DirectoryFigures> {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  if (!network)
    throw new ServiceUnavailableException(
      'DRep figures need CARDANO_NETWORK set to preview or mainnet.',
    );
  return cachedRead(
    figuresCache,
    gateway,
    () => loadFigures(gateway, network),
    (reason) => `Standalone DRep figures unavailable (${reason})`,
    'DRep figures are unavailable.',
  );
}
