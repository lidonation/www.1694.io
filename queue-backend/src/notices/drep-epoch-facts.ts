import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  actionRef,
  type GatewayAction,
} from '../governance-core/governance/gateway-actions';
import type { DelegationRead } from '../governance-core/governance/gateway-drep-delegations';
import type {
  Action,
  EpochReport,
} from '../governance-core/notifications/voting-center-notice.contract';
import { NoticeFailure } from './notice-job';

type Chain = Pick<BlockfrostService, 'readGatewayGovernance'>;

/** A single movement above this is named in the report: ₳100,000. */
export const LARGE_DELEGATION_LOVELACE = 100_000_000_000n;
const PAGE = 100;
/** Ranks are read for the first 1,000 DReps; a report below that has no rank line. */
export const RANK_PAGES = 10;
/** 2,000 votes since the oldest open action was submitted; no DRep comes near it. */
const VOTE_PAGES = 20;

const epoch = z.number().int().nonnegative();
const lovelace = z.string().regex(/^\d{1,20}$/);
const directoryRow = z.object({
  drep_id: z.string().min(1),
  registered: z.boolean(),
});
const historyRow = z.object({ epoch, amount: lovelace });
const voteRow = z.object({
  proposal_tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  proposal_cert_index: z.number().int().nonnegative(),
  epoch,
  counted: z.boolean(),
});

/** Whether the DRep is registered, and the newest epoch whose voting power is on record. */
export async function readRegistration(chain: Chain, drep: string) {
  const answer = await chain.readGatewayGovernance<unknown>('drep-directory', {
    drep,
  });
  const rows = z.array(directoryRow).max(1).parse(answer.data);
  return {
    registered: rows.some((row) => row.drep_id === drep && row.registered),
    powerEpoch: epoch.parse(
      (answer as { voting_power_epoch?: unknown }).voting_power_epoch,
    ),
  };
}

/**
 * Voting power when `closed` ended and when it began. An epoch's row is the power it
 * opens with, so the next epoch's row holds everything delegated during `closed`.
 */
export async function readPower(
  chain: Chain,
  drep: string,
  closed: number,
): Promise<EpochReport['power']> {
  const answer = await chain.readGatewayGovernance<unknown>(
    `dreps/${drep}/history`,
    { from: closed, to: closed + 1 },
  );
  const rows = z.array(historyRow).parse(answer.data);
  const at = (epoch: number) =>
    rows.find((row) => row.epoch === epoch)?.amount ?? null;
  const power = at(closed + 1);
  return power === null ? null : { lovelace: power, previous: at(closed) };
}

/**
 * The epochs in which the DRep voted on each action, by action reference, back to `since`.
 * Only actions with a vote the ledger still counts are listed: retiring drops a DRep's
 * votes for good, so after registering again those actions wait for a new one.
 */
export async function readVoteEpochs(
  chain: Chain,
  voter: string,
  since: number,
): Promise<Map<string, number[]>> {
  const votes = new Map<string, number[]>();
  let after: string | null = null;
  for (let page = 0; page < VOTE_PAGES; page++) {
    const answer = await chain.readGatewayGovernance<unknown>('votes', {
      voter_role: 'drep',
      voter,
      order: 'desc',
      limit: PAGE,
      ...(after ? { after } : {}),
    });
    for (const row of z.array(voteRow).parse(answer.data)) {
      if (row.epoch < since) return votes;
      const ref = `${row.proposal_tx_hash}#${row.proposal_cert_index}`;
      // Newest first, so the counted vote comes before the ones it replaced.
      if (!row.counted && !votes.has(ref)) continue;
      votes.set(ref, [...(votes.get(ref) ?? []), row.epoch]);
    }
    after = answer.next_cursor ?? null;
    if (!after) return votes;
  }
  throw new NoticeFailure('more votes than one report reads');
}

/** Places in the directory's voting-power order, read until every wanted DRep is found. */
export async function readRanks(
  chain: Chain,
  wanted: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const ranks = new Map<string, number>();
  let snapshot: string | undefined;
  for (let page = 1; page <= RANK_PAGES && ranks.size < wanted.size; page++) {
    const answer = await chain.readGatewayGovernance<unknown>(
      'drep-directory',
      {
        page,
        limit: PAGE,
        registration: 'registered',
        // Later pages come from the first page's capture, so nobody moves in between.
        ...(snapshot ? { snapshot } : {}),
      },
    );
    snapshot = z
      .string()
      .min(1)
      .parse((answer as { snapshot?: unknown }).snapshot);
    const rows = z.array(directoryRow).max(PAGE).parse(answer.data);
    rows.forEach(({ drep_id }, i) => {
      if (wanted.has(drep_id)) ranks.set(drep_id, (page - 1) * PAGE + i + 1);
    });
    if (rows.length < PAGE) break;
  }
  return ranks;
}

/** True when a DRep could vote on the action during `at`. */
export function openDuring(action: GatewayAction, at: number): boolean {
  // Voting is over in the epoch an action is ratified, dropped, expired or enacted in.
  const ended = [
    action.ratified_epoch,
    action.dropped_epoch,
    action.expired_epoch,
    action.enacted_epoch,
  ].some((epoch) => epoch !== null && epoch <= at);
  return (
    !ended &&
    action.submitted_epoch !== null &&
    action.submitted_epoch <= at &&
    action.expiration !== null &&
    action.expiration >= at
  );
}

/** Who joined and left in `closed`; null when the walk was cut, since counts would be short. */
export function delegatorChanges(
  read: Pick<DelegationRead, 'events' | 'truncated'>,
  closed: number,
): EpochReport['delegators'] {
  if (read.truncated) return null;
  const events = read.events.filter((event) => event.epoch === closed);
  const moved = (direction: 'arrived' | 'left') => {
    const amounts = events.filter((event) => event.direction === direction);
    // An unknown amount is still a delegator, but cannot be named the largest.
    const largest = amounts.reduce((max, { lovelace }) => {
      const amount = BigInt(lovelace ?? 0);
      return amount > max ? amount : max;
    }, 0n);
    return {
      count: amounts.length,
      largest: largest > LARGE_DELEGATION_LOVELACE ? largest.toString() : null,
    };
  };
  const joined = moved('arrived');
  const left = moved('left');
  return {
    joined: joined.count,
    left: left.count,
    largestJoined: joined.largest,
    largestLeft: left.largest,
  };
}

/** Actions voted on during `closed`, and the share of the actions open then with a vote. */
export function votingActivity(
  votes: ReadonlyMap<string, number[]>,
  eligible: readonly GatewayAction[],
  closed: number,
): EpochReport['activity'] {
  return {
    voted: [...votes.values()].filter((epochs) => epochs.includes(closed))
      .length,
    eligible: eligible.length,
    // A vote cast after the epoch ended does not count towards it.
    covered: eligible.filter((action) =>
      votes.get(actionRef(action))?.some((epoch) => epoch <= closed),
    ).length,
  };
}

/** The open actions with this DRep's vote on each, soonest to close first. */
export const openForDrep = (
  open: readonly Action[],
  votes: ReadonlyMap<string, number[]>,
): EpochReport['open'] =>
  open
    .map((action) => ({ action, voted: votes.has(action.id) }))
    .sort((a, b) => a.action.expiry - b.action.expiry);
