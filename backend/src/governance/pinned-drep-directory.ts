import { liveStakeAmount } from './gateway-live-stake';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import {
  DREP_DIRECTORY_PAGE_SIZE,
  type BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import type { Metrics } from '../common/types';
import { isVotingOption, sumLovelaceAsAda } from './drep-stake.util';
import {
  gatewayConcentration,
  gatewayShare as share,
} from './gateway-concentration';
import { gatewayFailureReason } from './gateway-failure';
import {
  gatewayPagination,
  matchesNumberedPage,
} from './gateway-numbered-page';

const readTimeoutMs = 3_500;
const cacheMs = 5 * 60_000;
const retryMs = 60_000;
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
  data: z.array(pinnedRow).max(DREP_DIRECTORY_PAGE_SIZE),
  pagination: gatewayPagination,
});
const figures = capture.extend({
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
>;
type Cached<T> = {
  value?: T;
  expiresAt: number;
  inFlight?: Promise<T>;
};
/** The public 503 text; failure reasons stay in the server log. */
export const DIRECTORY_UNAVAILABLE = 'The DRep directory is unavailable.';
const figuresCache = new WeakMap<BlockfrostService, Cached<DirectoryFigures>>();

/**
 * Five-minute cache per backend process with a one-minute retry after a
 * failure. The last good value keeps serving while it refreshes; with none, the
 * read is unavailable.
 */
async function cachedRead<T>(
  entries: WeakMap<BlockfrostService, Cached<T>>,
  gateway: BlockfrostService,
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
  page: number;
  limit: number;
  status?: 'active' | 'inactive';
  credential?: 'script';
  sort?: 'live_stake';
  order?: 'asc' | 'desc';
};

const pageRetryAt = new WeakMap<BlockfrostService, number>();

/**
 * One numbered gateway page. After a failure every page read answers 503 for a
 * minute without calling the gateway, so an outage costs one call per window.
 */
export async function getPinnedDRepPage(
  gateway: BlockfrostService,
  query: PinnedPageQuery,
) {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  if (!network) return null;
  if (Date.now() < (pageRetryAt.get(gateway) ?? 0))
    throw new ServiceUnavailableException(DIRECTORY_UNAVAILABLE);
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
      value.network !== network ||
      value.voting_power_epoch > value.epoch ||
      !matchesNumberedPage(value.pagination, query, value.data.length)
    )
      throw new Error('Inconsistent gateway directory page');
    validateRows(value.data);
    for (const [index, row] of value.data.entries()) {
      const prior = value.data[index - 1];
      const ordered =
        !prior ||
        (query.sort === 'live_stake'
          ? (() => {
              const a = prior.live_stake?.lovelace;
              const b = row.live_stake?.lovelace;
              if (a === undefined || b === undefined) {
                return (
                  a !== undefined ||
                  (b === undefined && prior.drep_id <= row.drep_id)
                );
              }
              const x = BigInt(a),
                y = BigInt(b);
              return x === y
                ? prior.drep_id <= row.drep_id
                : query.order === 'asc'
                  ? x < y
                  : x > y;
            })()
          : BigInt(prior.amount) > BigInt(row.amount) ||
            (BigInt(prior.amount) === BigInt(row.amount) &&
              prior.drep_id <= row.drep_id));
      if (
        (query.status && row.active !== (query.status === 'active')) ||
        (query.credential === 'script' && !row.has_script) ||
        !ordered
      )
        throw new Error('Unexpected filter or order in gateway directory page');
    }
    return {
      rows: value.data,
      pagination: { page, perPage: limit, total, totalPages: total_pages },
      freshness: {
        epoch: value.voting_power_epoch,
        chainEpoch: value.epoch,
        updatedAt: new Date(value.updated_at).toISOString(),
      },
    };
  } catch (error) {
    pageRetryAt.set(gateway, Date.now() + retryMs);
    logger.warn(
      `Pinned DRep page unavailable (${gatewayFailureReason(error)})`,
    );
    throw new ServiceUnavailableException(DIRECTORY_UNAVAILABLE);
  }
}

async function loadFigures(
  gateway: BlockfrostService,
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
  gateway: BlockfrostService,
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
