import { Logger } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import {
  DREP_DIRECTORY_PAGE_SIZE,
  type BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import type { Metrics } from '../common/types';
import { isVotingOption, sumLovelaceAsAda } from './drep-stake.util';
import { gatewayFailureReason } from './gateway-failure';

const maxPages = 100; // The gateway's 10,000-row capture limit.
const maxCaptureBytes = 8 * 1024 * 1024;
const readTimeoutMs = 3_500;
const cacheMs = 5 * 60_000;
const retryMs = 60_000;
const route = 'drep-directory';
const logger = new Logger('PinnedDRepDirectory');

export const gatewayDrepRow = z.object({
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
const token = z.string().min(1).max(512);
const share = z.number().min(0).max(100);
const capture = z.object({
  source: z.literal('dbsync'),
  network: z.enum(['preview', 'mainnet']),
  block_hash: z.string().regex(/^[0-9a-f]{64}$/),
  snapshot: token,
  epoch: count,
  voting_power_epoch: count,
  slot: count,
  block_height: count,
  updated_at: z.iso.datetime({ offset: true }),
});
const pinnedRow = gatewayDrepRow.extend({
  amount,
  registered: z.boolean(),
  active: z.boolean(),
  voted_actions: count,
  delegating_addresses: count,
});
const page = capture.extend({
  data: z.array(pinnedRow).max(DREP_DIRECTORY_PAGE_SIZE),
  next_cursor: token.nullable(),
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
    voting_power_concentration: z.object({
      top10: share,
      top25: share,
      top50: share,
      top100: share,
    }),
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

type Capture = z.infer<typeof capture>;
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
type Directory = { rows: Row[]; figures: DirectoryFigures };
const cache = new WeakMap<
  BlockfrostService,
  {
    value?: Directory | null;
    expiresAt: number;
    inFlight?: Promise<Directory | null>;
  }
>();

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

function sameCapture(a: Capture, b: Capture) {
  return (Object.keys(capture.shape) as (keyof Capture)[]).every(
    (key) => a[key] === b[key],
  );
}

function presentFigures(
  value: z.infer<typeof figures>,
  rows: Row[],
): DirectoryFigures {
  const data = value.data;
  const power = data.voting_power;
  const turnout = data.drep_turnout;
  const countable = rows.filter((row) => !isVotingOption(row.drep_id));
  if (
    BigInt(power.total) !==
      BigInt(power.delegated_to_dreps) +
        BigInt(power.always_abstain) +
        BigInt(power.always_no_confidence) ||
    data.registered_dreps !==
      countable.filter(({ registered }) => registered).length ||
    data.active_dreps !== countable.filter(({ active }) => active).length ||
    data.delegating_addresses !==
      rows.reduce((total, row) => total + row.delegating_addresses, 0) ||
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

async function load(
  gateway: BlockfrostService,
  network: 'preview' | 'mainnet',
): Promise<Directory> {
  const signal = AbortSignal.timeout(readTimeoutMs);
  const ids = new Set<string>();
  const cursors = new Set<string>();
  const rows: Row[] = [];
  let bytes = 0;
  let first: Capture | undefined;
  let after: string | null = null;
  for (let n = 0; n < maxPages; n++) {
    const params = after
      ? { after, limit: DREP_DIRECTORY_PAGE_SIZE }
      : { limit: DREP_DIRECTORY_PAGE_SIZE };
    const next = page.parse(
      await gateway.readGatewayGovernance(route, params, signal),
    );
    first ??= next;
    if (
      first.network !== network ||
      first.voting_power_epoch > first.epoch ||
      !sameCapture(first, next)
    ) {
      throw new Error('Inconsistent gateway directory capture');
    }
    bytes += Buffer.byteLength(JSON.stringify(next.data));
    if (bytes > maxCaptureBytes)
      throw new Error('Oversized gateway directory capture');
    for (const row of next.data) {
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
      rows.push(row);
    }
    after = next.next_cursor;
    if (after === null) {
      const totals = figures.parse(
        await gateway.readGatewayGovernance(
          `${route}/figures`,
          { snapshot: first.snapshot },
          signal,
        ),
      );
      if (!sameCapture(first, totals))
        throw new Error('Gateway figures do not match the directory capture');
      return { rows, figures: presentFigures(totals, rows) };
    }
    if (!next.data.length || cursors.has(after))
      throw new Error('Gateway directory cursor did not advance');
    cursors.add(after);
  }
  throw new Error('Gateway directory exceeds the maximum page count');
}

export async function getPinnedDRepDirectory(
  gateway: BlockfrostService,
): Promise<Directory | null> {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  if (!network) return null;
  let entry = cache.get(gateway);
  if (!entry) {
    entry = { expiresAt: 0 };
    cache.set(gateway, entry);
  }
  if (Date.now() < entry.expiresAt) return entry.value;
  const current = entry;
  current.inFlight ??= load(gateway, network)
    .catch((error: unknown) => {
      if (current.value !== null)
        logger.warn(
          `Pinned DRep directory unavailable (${gatewayFailureReason(error)}); using the existing directory readers`,
        );
      return null;
    })
    .then((value: Directory | null) => {
      current.value = value;
      current.expiresAt = Date.now() + (value ? cacheMs : retryMs);
      return value;
    })
    .finally(() => {
      current.inFlight = undefined;
    });
  // Like the v0 directory, keep serving the last complete capture while it
  // refreshes, so only a cold or failed load waits on the gateway walk.
  return current.value ?? current.inFlight;
}
