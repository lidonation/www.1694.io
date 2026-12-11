import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { canonicalActionId, resolveActionId } from './action-id';
import { gatewayFailureReason } from './gateway-failure';

/** The gateway's page-size cap for `activity/events`. */
export const ACTIVITY_EVENTS_PAGE = 100;
/**
 * Delegation pages stay smaller: a full delegation page can outrun the
 * gateway's per-statement read budget and answer `budget_exhausted`.
 */
export const ACTIVITY_DELEGATIONS_PAGE = 50;
/** Open-epoch counts change with every block, so they are re-read after this. */
const OPEN_EPOCH_MS = 60_000;
/** A closed epoch's counts only change on a rollback across its end. */
const CLOSED_EPOCH_MS = 15 * 60_000;
const MAX_EPOCHS = 256;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const voteEvent = z.object({
  kind: z.literal('vote'),
  tx_hash: hash,
  index: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
  at: z.string().refine((at) => Number.isFinite(Date.parse(at))),
  drep_id: z.string().min(1),
  cursor: z.string().min(1),
  vote: z.enum(['yes', 'no', 'abstain']),
  action_id: z.string().min(1),
  governance_type: z.string().min(1),
  anchor_url: z.string().nullable().optional(),
  anchor_hash: hash.nullable().optional(),
});
const eventsPage = z.object({ items: z.array(voteEvent) });
const delegationEvent = z.object({
  kind: z.literal('delegation'),
  tx_hash: hash,
  index: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
  at: z.string().refine((at) => Number.isFinite(Date.parse(at))),
  drep_id: z.string().min(1),
  stake_address: z.string().min(1).nullable().optional(),
  /** Not served yet; read when the gateway adds the delegated amount. */
  amount: z.string().regex(/^\d+$/).nullable().optional(),
});
const delegationsPage = z.object({ items: z.array(delegationEvent) });
const count = z.number().int().nonnegative();
const epochCounts = z.object({
  epoch: z.number().int().nonnegative(),
  closed: z.boolean(),
  counts: z.object({ votes: count, delegations: count.optional() }),
});

/** One DRep vote as the activity feed shows it: a raw chain event, replaced votes included. */
export interface ActivityVote {
  id: string;
  /** Microseconds since the Unix epoch, as the feed orders events. */
  time: number;
  voter: string;
  proposal_id: string;
  /** `<tx hash>#<index>` of the action voted on. */
  ref: string;
  vote: 'yes' | 'no' | 'abstain';
  block_time: string;
  epoch: number;
  anchor_url: string | null;
  anchor_hash: string | null;
  governance_type: string;
}

/** One vote delegation as the activity feed shows it; the amount is null until the gateway serves it. */
export interface ActivityDelegation {
  id: string;
  /** Microseconds since the Unix epoch, as the feed orders events. */
  time: number;
  drep_id: string;
  stake_address: string | null;
  timestamp: string;
  epoch: number;
  amount_lovelace: string | null;
}

export interface ActivityDelegationPage {
  delegations: ActivityDelegation[];
  next: string | null;
}

/** The feed filters that narrow its votes. */
export interface ActivityVoteFilter {
  drep?: string;
  action?: string;
  type?: string;
}

/** Gateway query parameters of a feed filter, shared by both activity routes. */
export type ActivityVoteParameters = Record<string, string>;

export interface ActivityVotePage {
  votes: ActivityVote[];
  /** Pass back as `after` with the same filters, order and limit. */
  next: string | null;
}

export interface ActivityEpochVotes {
  epoch: number;
  votes: number;
  delegations: number;
  closed: boolean;
  /** The indexed tip the count was read at; null for an epoch it has not reached. */
  updatedAt: string | null;
}

/** A DRep ID the gateway accepts: bech32, an automatic DRep, or a 28-byte key hash as CIP-105. */
function gatewayDrep(drep: string): string | null {
  if (/^drep_always_(abstain|no_confidence)$/.test(drep)) return drep;
  if (/^[0-9a-f]{56}$/i.test(drep))
    return bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(drep.toLowerCase(), 'hex')),
    );
  try {
    const { prefix } = bech32.decode(drep, 128);
    return prefix === 'drep' || prefix === 'drep_script' ? drep : null;
  } catch {
    return null;
  }
}

/**
 * The `activity/events` and `activity/epochs` parameters of a feed filter.
 * Votes are always asked for alone; an action or DRep no ledger ID can name
 * matches nothing, so it is null rather than a failed read.
 */
export function activityVoteParameters(
  filter: ActivityVoteFilter,
): ActivityVoteParameters | null {
  const parameters: ActivityVoteParameters = { category: 'vote' };
  if (filter.drep) {
    const drep = gatewayDrep(filter.drep);
    if (!drep) return null;
    parameters.drep = drep;
  }
  if (filter.action) {
    try {
      parameters.action = canonicalActionId(resolveActionId(filter.action));
    } catch {
      return null;
    }
  }
  if (filter.type) parameters.type = filter.type;
  return parameters;
}

/**
 * The `activity/events` parameters of the feed's delegations. Delegations
 * answer only the DRep filter; an action or type filter matches none.
 */
export function activityDelegationParameters(
  filter: ActivityVoteFilter,
): ActivityVoteParameters | null {
  if (filter.action || filter.type) return null;
  const parameters: ActivityVoteParameters = { category: 'delegation' };
  if (filter.drep) {
    const drep = gatewayDrep(filter.drep);
    if (!drep) return null;
    parameters.drep = drep;
  }
  return parameters;
}

export interface EventsPage {
  order: 'asc' | 'desc';
  limit: number;
  at?: number;
  after?: string;
}

function pageQuery(
  parameters: ActivityVoteParameters,
  page: EventsPage,
  cap = ACTIVITY_EVENTS_PAGE,
) {
  const query: Record<string, string | number> = {
    ...parameters,
    order: page.order,
    limit: Math.min(Math.max(1, page.limit), cap),
  };
  if (page.after) query.after = page.after;
  else if (page.at !== undefined) query.at = page.at;
  return query;
}

/** Microseconds of an ISO time, keeping any digits below the millisecond. */
const micros = (iso: string) =>
  Date.parse(iso) * 1000 +
  Number((/\.\d{3}(\d{1,3})/.exec(iso)?.[1] ?? '').padEnd(3, '0'));

/** The route's own 404 for an epoch past the indexed tip; any other 404 is an unknown or missing route. */
const epochNotReached = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable &&
  error.status === 404 &&
  error.code === 'not_found';

const unavailable = (route: string, error: unknown, logger: Logger) => {
  logger.warn(`Gateway ${route} unavailable (${gatewayFailureReason(error)})`);
  return new ServiceUnavailableException('Governance activity is unavailable.');
};

/**
 * Network-wide DRep votes read from the Cardano gateway's activity routes at
 * request time: one filtered page of `activity/events`, or one epoch's counts
 * from `activity/epochs/{epoch}`. Nothing is mirrored; the gateway marks this
 * history unverified, and a stale or unavailable gateway is a 503.
 */
@Injectable()
export class GatewayActivity {
  private readonly logger = new Logger(GatewayActivity.name);
  private readonly epochs = new Map<
    string,
    { until: number; value: Promise<ActivityEpochVotes> }
  >();

  constructor(private readonly chain: BlockfrostService) {}

  /** One page of votes, newest first for `desc`; `at` is an inclusive Unix-second anchor. */
  async votes(
    parameters: ActivityVoteParameters,
    page: EventsPage,
  ): Promise<ActivityVotePage> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        'activity/events',
        pageQuery(parameters, page),
      );
      return {
        votes: eventsPage.parse(answer.data).items.map((event) => {
          const ref = resolveActionId(event.action_id);
          return {
            id: `${event.tx_hash}:${event.index}`,
            time: micros(event.at),
            voter: event.drep_id,
            proposal_id: event.action_id,
            ref,
            vote: event.vote,
            block_time: new Date(event.at).toISOString(),
            epoch: event.epoch,
            anchor_url: event.anchor_url ?? null,
            anchor_hash: event.anchor_hash ?? null,
            governance_type: event.governance_type,
          };
        }),
        next: answer.next_cursor ?? null,
      };
    } catch (error) {
      throw unavailable('activity/events', error, this.logger);
    }
  }

  /** One page of vote delegations, newest first for `desc`; `at` is an inclusive Unix-second anchor. */
  async delegations(
    parameters: ActivityVoteParameters,
    page: EventsPage,
  ): Promise<ActivityDelegationPage> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        'activity/events',
        pageQuery(parameters, page, ACTIVITY_DELEGATIONS_PAGE),
      );
      return {
        delegations: delegationsPage.parse(answer.data).items.map((event) => ({
          id: `${event.tx_hash}:${event.index}`,
          time: micros(event.at),
          drep_id: event.drep_id,
          stake_address: event.stake_address ?? null,
          timestamp: new Date(event.at).toISOString(),
          epoch: event.epoch,
          amount_lovelace: event.amount ?? null,
        })),
        next: answer.next_cursor ?? null,
      };
    } catch (error) {
      throw unavailable('activity/events', error, this.logger);
    }
  }

  /**
   * Raw vote count of one epoch under the filter: every vote cast, replaced
   * votes included, as the feed lists them. An epoch the indexed chain has not
   * reached has no votes yet.
   */
  epochVotes(
    epoch: number,
    parameters: ActivityVoteParameters,
  ): Promise<ActivityEpochVotes> {
    const key = JSON.stringify([epoch, parameters]);
    const now = Date.now();
    const held = this.epochs.get(key);
    if (held && held.until > now) return held.value;
    const value = this.readEpoch(epoch, parameters);
    this.hold(key, value, now + OPEN_EPOCH_MS);
    const current = () => this.epochs.get(key)?.value === value;
    value.then(
      (answer) => {
        if (answer.closed && current())
          this.hold(key, value, Date.now() + CLOSED_EPOCH_MS);
      },
      () => {
        if (current()) this.epochs.delete(key);
      },
    );
    return value;
  }

  private hold(key: string, value: Promise<ActivityEpochVotes>, until: number) {
    this.epochs.delete(key);
    if (this.epochs.size >= MAX_EPOCHS)
      this.epochs.delete(this.epochs.keys().next().value as string);
    this.epochs.set(key, { until, value });
  }

  private async readEpoch(
    epoch: number,
    parameters: ActivityVoteParameters,
  ): Promise<ActivityEpochVotes> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        `activity/epochs/${epoch}`,
        parameters,
      );
      const data = epochCounts.parse(answer.data);
      if (data.epoch !== epoch) throw new Error('epoch mismatch');
      return {
        epoch,
        votes: data.counts.votes,
        delegations: data.counts.delegations ?? 0,
        closed: data.closed,
        updatedAt: answer.updated_at,
      };
    } catch (error) {
      if (epochNotReached(error))
        return {
          epoch,
          votes: 0,
          delegations: 0,
          closed: false,
          updatedAt: null,
        };
      throw unavailable('activity/epochs', error, this.logger);
    }
  }
}
