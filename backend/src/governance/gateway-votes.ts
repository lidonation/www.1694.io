import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type {
  TallyAction,
  TallyAggregate,
  TallyVote,
} from '../common/governance-tally.types';
import { canonicalActionId, resolveActionId } from './action-id';
import {
  committeeContext,
  committeeReadNetwork,
  unavailableCommittee,
} from './committee-epoch';
import { FAILED_READ_MS, loadGatewayCommittees } from './committee-gateway';
import {
  actionRef,
  CHAIN_CACHE,
  GatewayActions,
  mapBounded,
  type ChainCache,
  type GatewayAction,
} from './gateway-actions';
import { gatewayFailureReason } from './gateway-failure';
import { calculateTally } from './governance-tally';
import {
  epochParameters,
  registerTallySource,
  tallyEnvelope,
  type TallyEnvelope,
} from './governance-tally-source';

/** Tallies and votes of an open action, and the DRep vote log, are re-read after this. */
export const OPEN_VOTES_MS = 60_000;
/** Pool default votes of the current epoch follow re-delegations, so they are re-read after this. */
const OPEN_DISTRIBUTION_MS = 15 * 60_000;
/** Without any DRep vote log yet, a failed read is retried after this. */
const LOG_RETRY_MS = 5_000;
/** Full-page retention is bounded, not a chain-finality assertion. */
export const VOTE_LOG_MAX_AGE_MS = 15 * 60_000;
const PAGE = 100;
const MAX_MEMO = 4096;

const count = z.number().int().nonnegative();
const lovelace = z.string().regex(/^\d+$/);
const epoch = z.number().int().nonnegative();
const counts = z.object({ yes: count, no: count, abstain: count });
const tallyData = z.object({
  open: z.boolean(),
  power_epoch: epoch,
  drep: z.object({
    votes: counts,
    lovelace: z
      .object({
        yes: lovelace,
        no: lovelace,
        abstain: lovelace,
        not_voted: lovelace,
        always_no_confidence: lovelace,
      })
      .nullable(),
  }),
  spo: z.object({
    votes: counts,
    lovelace: z
      .object({
        yes: lovelace,
        no: lovelace,
        abstain: lovelace,
        not_voted: lovelace,
      })
      .nullable(),
  }),
  constitutional_committee: counts,
});
const voteRow = z.object({
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: z.number().int().nonnegative(),
  proposal_id: z.string().min(1),
  proposal_tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  proposal_cert_index: z.number().int().nonnegative(),
  voter_role: z.enum(['drep', 'spo', 'constitutional_committee']),
  voter: z.string().min(1),
  voter_has_script: z.boolean().nullable(),
  vote: z.enum(['yes', 'no', 'abstain']),
  counted: z.boolean(),
  epoch,
  slot: z.number().int().nonnegative(),
  voted_at: z.string().min(1),
  anchor_url: z.string().nullable(),
  anchor_hash: z.string().nullable(),
  voting_power: lovelace.nullable(),
  power_epoch: epoch.nullable(),
});
const poolRow = z.object({
  pool_id: z.string().min(1),
  voting_power: lovelace.nullable(),
  default_vote: z.string().nullable(),
});

export type GatewayTally = z.infer<typeof tallyData>;
export type GatewayVote = z.infer<typeof voteRow>;
export type VoterRole = GatewayVote['voter_role'];
type Pool = z.infer<typeof poolRow>;
type Held = { until: number; value: Promise<unknown> };
interface VoteLog {
  rows: GatewayVote[];
  /** Rows retained until this log generation expires. */
  settled: number;
  /** The cursor after the last full page. */
  cursor: string | null;
  at: number;
  expiresAt: number;
}

const POOL_TYPES = new Set([
  'no_confidence',
  'new_committee',
  'info_action',
  'parameter_change',
]);
/** Votes on a closed action never change, so they are kept in the shared cache. */
export const isClosedAction = (a: GatewayAction) =>
  [a.ratified_epoch, a.enacted_epoch, a.dropped_epoch, a.expired_epoch].some(
    (e) => e !== null,
  );

/**
 * Action votes and tallies read from the Cardano gateway at request time. A
 * closed action's answers never change, so they are kept in the shared cache;
 * an open action's are held in memory for a minute. A failed read is held for
 * a short while, so an outage costs one request per window, not per page.
 */
@Injectable()
export class GatewayVotes implements OnApplicationBootstrap {
  private readonly logger = new Logger(GatewayVotes.name);
  private readonly memo = new Map<string, Held>();
  private log?: VoteLog;
  private logRetryAt = 0;
  private logInFlight?: Promise<GatewayVote[]>;

  constructor(
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
    private readonly actions: GatewayActions,
  ) {
    registerTallySource(chain, this);
  }

  onApplicationBootstrap() {
    void this.warm();
  }

  /** Loads the DRep vote log in the background; a failure is logged once by the load itself. */
  async warm(): Promise<void> {
    await this.drepVotes().catch(() => undefined);
  }

  /** Tallies keyed by the given IDs; an action the ledger lacks, or whose tally cannot be read, is left out. */
  async tallies(
    ids: string[],
    { includeCommitteeNonVoters = false } = {},
  ): Promise<Map<string, TallyEnvelope>> {
    const wanted = [...new Set(ids)].flatMap((id) => {
      try {
        return [{ id, ref: resolveActionId(id) }];
      } catch {
        return [];
      }
    });
    if (!wanted.length) return new Map();
    let byRef: Map<string, GatewayAction>;
    try {
      ({ byRef } = await this.actions.snapshot());
    } catch {
      return new Map();
    }
    const results = await mapBounded(wanted, async ({ id, ref }) => {
      try {
        // An action missing from the snapshot is looked up; that read can fail too.
        const action = byRef.get(ref) ?? (await this.actions.find(ref));
        if (!action) return null;
        return [
          id,
          await this.tallyOf(action, includeCommitteeNonVoters),
        ] as const;
      } catch {
        return null;
      }
    });
    return new Map(results.filter((r) => r !== null));
  }

  /** The counted totals of one action, as the gateway weighs them. */
  tally(action: GatewayAction): Promise<GatewayTally> {
    return this.remembered(
      `tally:${actionRef(action)}`,
      OPEN_VOTES_MS,
      async () => {
        const answer = await this.chain.readGatewayGovernance<unknown>(
          `proposals/${action.tx_hash}/${action.cert_index}/tally`,
        );
        const value = tallyData.parse(answer.data);
        return { value, final: !value.open };
      },
    );
  }

  /** One page of vote events, including replaced votes, newest first. */
  async actionVotesPage(
    action: GatewayAction,
    role: VoterRole,
    { after, limit = PAGE }: { after?: string; limit?: number } = {},
  ): Promise<{
    rows: GatewayVote[];
    nextCursor: string | null;
    indexedSlot: number;
  }> {
    const proposal = canonicalActionId(actionRef(action));
    const page = await this.chain.readGatewayGovernance<unknown>('votes', {
      proposal,
      voter_role: role,
      order: 'desc',
      limit,
      ...(after === undefined ? {} : { after }),
    });
    const rows = z.array(voteRow).parse(page.data);
    if (
      rows.some(
        (row) => row.proposal_id !== proposal || row.voter_role !== role,
      )
    )
      throw new Error('Unexpected action vote');
    return {
      rows,
      indexedSlot: page.slot,
      nextCursor: page.next_cursor ?? null,
    };
  }

  /** Every vote cast on one action by one role, in chain order, replaced votes included. */
  actionVotes(action: GatewayAction, role: VoterRole): Promise<GatewayVote[]> {
    return this.remembered(
      `votes:${actionRef(action)}:${role}`,
      OPEN_VOTES_MS,
      async () => ({
        value: (
          await this.readPages(
            'votes',
            {
              proposal: canonicalActionId(actionRef(action)),
              voter_role: role,
            },
            voteRow,
          )
        ).rows,
        final: isClosedAction(action),
      }),
    );
  }

  /**
   * Every DRep vote, in chain order. Full pages are shared within a fixed
   * 15-minute generation; the tail is re-read at most once a minute. A failed
   * refresh may serve the previous log only until its generation expires.
   * This bounds rollback staleness; it does not establish canonical finality.
   *
   * A row's `counted` flag is as of the page's first read: a later vote on the
   * same action replaces it on chain but not in a cached page. Derive the
   * latest vote from the log order (see `latestVotes`), never from `counted`.
   */
  async drepVotes(): Promise<GatewayVote[]> {
    const now = Date.now();
    if (this.log && now >= this.log.expiresAt) this.log = undefined;
    if (
      this.log &&
      (now - this.log.at < OPEN_VOTES_MS || now < this.logRetryAt)
    )
      return this.log.rows;
    if (!this.log && now < this.logRetryAt)
      throw new ServiceUnavailableException('DRep votes are unavailable.');
    this.logInFlight ??= this.refreshLog().finally(
      () => (this.logInFlight = undefined),
    );
    return this.logInFlight;
  }

  private async refreshLog(restarted = false): Promise<GatewayVote[]> {
    const previous = restarted ? undefined : this.log;
    const generation = Math.floor(Date.now() / VOTE_LOG_MAX_AGE_MS);
    const expiresAt = (generation + 1) * VOTE_LOG_MAX_AGE_MS;
    try {
      const rows = previous ? previous.rows.slice(0, previous.settled) : [];
      let settled = rows.length;
      let cursor = previous?.cursor ?? null;
      let after = cursor;
      let settling = true;
      const seen = new Set<string>();
      for (;;) {
        const key = `votes:drep:v3:${generation}:after:${after ?? 'start'}`;
        const page =
          (!restarted &&
            settling &&
            (await this.cached<{ rows: GatewayVote[]; next: string | null }>(
              key,
            ))) ||
          (await this.readLogPage(after, key, expiresAt));
        rows.push(...page.rows);
        if (settling && page.rows.length === PAGE && page.next) {
          settled = rows.length;
          cursor = page.next;
        } else settling = false;
        if (!page.next) break;
        if (seen.has(page.next)) throw new Error('repeated vote cursor');
        seen.add(page.next);
        after = page.next;
      }
      if (Date.now() >= expiresAt)
        throw new Error('Vote log generation expired during refresh');
      this.log = { rows, settled, cursor, at: Date.now(), expiresAt };
      return rows;
    } catch (error) {
      if (
        !restarted &&
        error instanceof GatewayGovernanceUnavailable &&
        error.status === 409
      ) {
        this.log = undefined;
        return this.refreshLog(true);
      }
      this.logger.warn(
        `DRep votes unavailable (${gatewayFailureReason(error)})`,
      );
      const usable = previous && Date.now() < previous.expiresAt;
      this.logRetryAt = Date.now() + (usable ? OPEN_VOTES_MS : LOG_RETRY_MS);
      if (usable) return previous.rows;
      this.log = undefined;
      throw new ServiceUnavailableException('DRep votes are unavailable.');
    }
  }

  private async readLogPage(
    after: string | null,
    key: string,
    expiresAt: number,
  ) {
    const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
      voter_role: 'drep',
      order: 'asc',
      limit: PAGE,
      ...(after ? { after } : {}),
    });
    const page = {
      rows: z.array(voteRow).parse(answer.data),
      next: answer.next_cursor ?? null,
    };
    const ttl = Math.ceil((expiresAt - Date.now()) / 1000);
    if (page.rows.length === PAGE && page.next && ttl > 0)
      await this.store(key, page, ttl);
    return page;
  }

  private async tallyOf(
    action: GatewayAction,
    includeCommitteeNonVoters: boolean,
  ): Promise<TallyEnvelope> {
    const counted = await this.tally(action);
    const at = counted.power_epoch;
    const network = committeeReadNetwork();
    const [parameters, description, committeeVotes] = await Promise.all([
      epochParameters(this.chain, at),
      action.governance_type === 'parameter_change'
        ? this.actions.description(action).catch(() => null)
        : null,
      this.part(this.actionVotes(action, 'constitutional_committee')),
    ]);
    const committee =
      network && committeeVotes
        ? committeeContext(
            (
              await loadGatewayCommittees(
                this.chain,
                network,
                [at],
                committeeVotes.map((v) => ({ vote_epoch: v.epoch })),
              )
            ).get(at),
            network,
            at,
          )
        : unavailableCommittee();
    const major =
      parameters?.protocol_major_ver ?? parameters?.protocol_major ?? null;
    const pools = counted.spo.lovelace;
    let defaults: { abstain: string; noConfidence: string } | null | undefined;
    if (
      pools &&
      typeof major === 'number' &&
      major >= 10 &&
      POOL_TYPES.has(action.governance_type)
    )
      defaults =
        pools.not_voted === '0'
          ? { abstain: '0', noConfidence: '0' }
          : await this.part(this.poolDefaults(action, at));
    const aggregate: TallyAggregate = {
      drep: {
        votes: counted.drep.votes,
        lovelace: counted.drep.lovelace && {
          yes: counted.drep.lovelace.yes,
          no: counted.drep.lovelace.no,
          abstain: counted.drep.lovelace.abstain,
          notVoted: counted.drep.lovelace.not_voted,
          alwaysNoConfidence: counted.drep.lovelace.always_no_confidence,
        },
      },
      spo: {
        votes: counted.spo.votes,
        lovelace: pools && {
          yes: pools.yes,
          no: pools.no,
          abstain: pools.abstain,
          notVoted: pools.not_voted,
          defaults,
        },
      },
      committee: counted.constitutional_committee,
    };
    const tallyAction: TallyAction = {
      id: action.id,
      governance_type: action.governance_type,
      governance_description: description,
      expiration_epoch: action.expiration,
      ratified_epoch: action.ratified_epoch,
      enacted_epoch: action.enacted_epoch,
      dropped_epoch: action.dropped_epoch,
      expired_epoch: action.expired_epoch,
    };
    const votes: TallyVote[] = (committeeVotes ?? [])
      .filter((v) => v.counted)
      .reverse()
      .map((v) => ({
        voter: v.voter,
        voter_role: v.voter_role,
        vote: v.vote,
        voting_power_lovelace: null,
        vote_epoch: v.epoch,
      }));
    return tallyEnvelope(
      calculateTally(
        tallyAction,
        votes,
        {
          epoch: at,
          parameters,
          ...committee,
          drepDistribution: null,
          poolDistribution: null,
          aggregate,
        },
        includeCommitteeNonVoters,
      ),
    );
  }

  /** Stake of the pools that did not vote, by the default their reward account gives them. */
  private async poolDefaults(action: GatewayAction, at: number) {
    const [voters, pools] = await Promise.all([
      this.actionVotes(action, 'spo'),
      this.spoDistribution(at),
    ]);
    const voted = new Set(voters.filter((v) => v.counted).map((v) => v.voter));
    let abstain = 0n;
    let noConfidence = 0n;
    for (const pool of pools) {
      if (voted.has(pool.pool_id) || pool.voting_power === null) continue;
      if (pool.default_vote === 'abstain') abstain += BigInt(pool.voting_power);
      else if (pool.default_vote === 'no_confidence')
        noConfidence += BigInt(pool.voting_power);
    }
    return { abstain: String(abstain), noConfidence: String(noConfidence) };
  }

  private spoDistribution(at: number): Promise<Pool[]> {
    return this.remembered(
      `spo-distribution:${at}`,
      OPEN_DISTRIBUTION_MS,
      async () => {
        const { rows, epoch: tip } = await this.readPages(
          `spo-distribution/${at}`,
          {},
          poolRow,
        );
        return { value: rows, final: at < tip };
      },
    );
  }

  /** A part of a tally: its failure was logged where it was read, and leaves the part unavailable. */
  private part<T>(value: Promise<T>): Promise<T | null> {
    return value.catch(() => null);
  }

  private async readPages<T>(
    route: string,
    query: Record<string, string | number>,
    row: z.ZodType<T>,
  ): Promise<{ rows: T[]; epoch: number }> {
    const rows: T[] = [];
    const seen = new Set<string>();
    let after: string | null = null;
    for (;;) {
      const page = await this.chain.readGatewayGovernance<unknown>(route, {
        ...query,
        limit: PAGE,
        ...(after ? { after } : {}),
      });
      rows.push(...z.array(row).parse(page.data));
      after = page.next_cursor ?? null;
      if (!after) return { rows, epoch: page.epoch };
      if (seen.has(after)) throw new Error('repeated list cursor');
      seen.add(after);
    }
  }

  /**
   * A shared-cache hit is final. Otherwise the gateway is read once for every
   * concurrent caller: a final answer is kept, an open one for `openMs`, and a
   * failure for FAILED_READ_MS.
   */
  private remembered<T>(
    key: string,
    openMs: number,
    read: () => Promise<{ value: T; final: boolean }>,
  ): Promise<T> {
    const hit = this.memo.get(key);
    if (hit && Date.now() < hit.until) return hit.value as Promise<T>;
    const entry: Held = { until: Infinity, value: Promise.resolve() };
    const value = (async () => {
      const stored = await this.cached<T>(key);
      if (stored !== null) return stored;
      let answer: { value: T; final: boolean };
      try {
        answer = await read();
      } catch (error) {
        entry.until = Date.now() + FAILED_READ_MS;
        this.logger.warn(
          `Gateway ${key.split(':')[0]} unavailable (${gatewayFailureReason(error)})`,
        );
        throw error;
      }
      if (answer.final) await this.store(key, answer.value);
      else entry.until = Date.now() + openMs;
      return answer.value;
    })();
    entry.value = value;
    value.catch(() => undefined);
    this.memo.delete(key);
    if (this.memo.size >= MAX_MEMO) {
      const [oldest] = this.memo.keys();
      this.memo.delete(oldest);
    }
    this.memo.set(key, entry);
    return value;
  }

  private async cached<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch {
      return null;
    }
  }

  private async store(
    key: string,
    value: unknown,
    ttlSeconds?: number,
  ): Promise<void> {
    try {
      await this.cache.set(key, value, ttlSeconds);
    } catch {
      return;
    }
  }
}
