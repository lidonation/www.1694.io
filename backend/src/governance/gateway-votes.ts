import { actionTurnout, type ActionTurnout } from './action-turnout';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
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
import { hardcodedCommitteeSnapshot } from './committee-roster';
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

/** Tallies and votes of an open action are re-read after this. */
export const OPEN_VOTES_MS = 60_000;
const PAGE = 100;
const MAX_MEMO = 4096;

const count = z.number().int().nonnegative();
const lovelace = z.string().regex(/^\d+$/);
const epoch = z.number().int().nonnegative();
const counts = z.object({ yes: count, no: count, abstain: count });
const choice = z.enum(['yes', 'no', 'abstain']);
const voterRole = z.enum(['drep', 'spo', 'constitutional_committee']);
const tallyData = z.object({
  open: z.boolean(),
  power_epoch: epoch,
  drep: z.object({
    votes: counts,
    not_voted_count: count.nullish(),
    lovelace: z
      .object({
        yes: lovelace,
        no: lovelace,
        abstain: lovelace,
        not_voted: lovelace,
        always_no_confidence: lovelace,
        inactive: lovelace.optional(),
      })
      .nullable(),
  }),
  spo: z.object({
    votes: counts,
    not_voted_count: count.nullish(),
    lovelace: z
      .object({
        yes: lovelace,
        no: lovelace,
        abstain: lovelace,
        not_voted: lovelace,
        /** Silent pools by their reward account's default vote, within `not_voted`. */
        always_abstain: lovelace.optional(),
        always_no_confidence: lovelace.optional(),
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
  voter_role: voterRole,
  voter: z.string().min(1),
  voter_has_script: z.boolean().nullable(),
  vote: choice,
  counted: z.boolean(),
  epoch,
  slot: z.number().int().nonnegative(),
  voted_at: z.string().min(1),
  anchor_url: z.string().nullable(),
  anchor_hash: z.string().nullable(),
  voting_power: lovelace.nullable(),
  power_epoch: epoch.nullable(),
});
const voterRow = z.object({
  voter_role: voterRole,
  voter: z.string().min(1),
  voter_has_script: z.boolean().nullable(),
  vote: choice,
  block_time: z.iso.datetime(),
  epoch,
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  anchor_url: z.string().nullable(),
  anchor_hash: z.string().nullable(),
  voting_power: lovelace.nullable(),
  power_epoch: epoch,
  replaced: z.object({ vote: choice, epoch }).nullable(),
  name: z.string().nullable(),
  ticker: z.string().nullable(),
});
const votersPage = z.object({
  data: z.array(voterRow),
  pagination: z.object({
    page: count.min(1),
    limit: count.min(1).max(PAGE),
    total: count,
    total_pages: count,
  }),
  counts,
});

export type GatewayTally = z.infer<typeof tallyData>;
type PoolLovelace = NonNullable<GatewayTally['spo']['lovelace']>;

/**
 * Silent pool stake by its default vote. Without silent stake none is needed;
 * otherwise `null` while the gateway does not report the split.
 */
const poolDefaults = (pools: PoolLovelace) =>
  pools.always_abstain !== undefined && pools.always_no_confidence !== undefined
    ? {
        abstain: pools.always_abstain,
        noConfidence: pools.always_no_confidence,
      }
    : BigInt(pools.not_voted) === 0n
      ? { abstain: '0', noConfidence: '0' }
      : null;
export type GatewayVote = z.infer<typeof voteRow>;
export type VoterRole = GatewayVote['voter_role'];
/** A voter's latest cast vote on one action and the vote it replaced. */
export type GatewayVoter = z.infer<typeof voterRow>;
export type VoteCounts = z.infer<typeof counts>;
export type VotersQuery = {
  role: VoterRole;
  vote?: GatewayVote['vote'];
  q?: string;
  sort?: 'power' | 'newest' | 'oldest';
  page?: number;
  limit?: number;
};
export type VotersPage = {
  rows: GatewayVoter[];
  total: number;
  counts: VoteCounts;
};
type Held = { until: number; value: Promise<unknown> };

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
export class GatewayVotes {
  private readonly logger = new Logger(GatewayVotes.name);
  private readonly memo = new Map<string, Held>();

  constructor(
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
    private readonly actions: GatewayActions,
  ) {
    registerTallySource(chain, this);
  }

  // Opt-in callers get null for a failed read; an absent action still has no entry.
  async tallies(
    ids: string[],
    options?: {
      includeCommitteeNonVoters?: boolean;
      includeUnavailable?: false;
    },
  ): Promise<Map<string, TallyEnvelope>>;
  async tallies(
    ids: string[],
    options: { includeCommitteeNonVoters?: boolean; includeUnavailable: true },
  ): Promise<Map<string, TallyEnvelope | null>>;
  async tallies(
    ids: string[],
    { includeCommitteeNonVoters = false, includeUnavailable = false } = {},
  ): Promise<Map<string, TallyEnvelope | null>> {
    const wanted = [...new Set(ids)].flatMap((id) => {
      try {
        return [{ id, ref: resolveActionId(id) }];
      } catch {
        return [];
      }
    });
    if (!wanted.length) return new Map();
    const failed = (id: string) =>
      includeUnavailable ? ([id, null] as const) : null;
    let byRef: Map<string, GatewayAction>;
    try {
      byRef = await this.actions.byIds(wanted.map(({ ref }) => ref));
    } catch {
      return new Map(
        includeUnavailable ? wanted.map(({ id }) => [id, null]) : [],
      );
    }
    const results = await mapBounded(wanted, async ({ id, ref }) => {
      const action = byRef.get(ref);
      if (!action) return null;
      try {
        return [
          id,
          await this.tallyOf(action, includeCommitteeNonVoters),
        ] as const;
      } catch {
        return failed(id);
      }
    });
    return new Map(results.filter((r) => r !== null));
  }

  turnout(
    action: Pick<GatewayAction, 'tx_hash' | 'cert_index'>,
  ): Promise<ActionTurnout> {
    return this.remembered(
      `turnout:v1:${actionRef(action)}`,
      OPEN_VOTES_MS,
      async () => {
        const answer = await this.chain.readGatewayGovernance<unknown>(
          `proposals/${action.tx_hash}/${action.cert_index}/turnout`,
        );
        const value = actionTurnout.parse(answer.data);
        if (resolveActionId(value.id) !== actionRef(action))
          throw new Error('Turnout action mismatch');
        return { value, final: false };
      },
    );
  }

  /** The counted totals of one action, as the gateway weighs them. */
  tally(action: GatewayAction): Promise<GatewayTally> {
    return this.remembered(
      // v2: tallies cached before the pool defaults were read from the tally lack them.
      `tally:v2:${actionRef(action)}`,
      OPEN_VOTES_MS,
      async () => {
        const answer = await this.chain.readGatewayGovernance<unknown>(
          `proposals/${action.tx_hash}/${action.cert_index}/tally`,
        );
        const value = tallyData.parse(answer.data);
        // A closed tally lacking pool defaults is not kept for good, so it is
        // read again once the gateway reports them.
        const pools = value.spo.lovelace;
        return {
          value,
          final:
            !value.open && (pools === null || poolDefaults(pools) !== null),
        };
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

  /**
   * One numbered page of an action's voters, newest vote per voter, with the
   * total and per-choice counts after every filter. The gateway collapses the
   * history, so no caller walks every vote event to build the list.
   */
  async actionVoters(
    action: GatewayAction,
    { role, vote, q = '', sort = 'power', page = 1, limit = PAGE }: VotersQuery,
  ): Promise<VotersPage> {
    const answer = await this.chain.readGatewayGovernance<unknown>(
      `proposals/${action.tx_hash}/${action.cert_index}/voters`,
      {
        role,
        sort,
        page,
        limit,
        ...(vote ? { vote } : {}),
        ...(q ? { q } : {}),
      },
    );
    const { data, pagination, counts } = votersPage.parse(answer);
    if (
      pagination.page !== page ||
      pagination.limit !== limit ||
      data.length > limit ||
      counts.yes + counts.no + counts.abstain !== pagination.total ||
      (vote && counts[vote] !== pagination.total) ||
      data.some((row) => row.voter_role !== role || (vote && row.vote !== vote))
    )
      throw new Error('Unexpected action voters page');
    return { rows: data, total: pagination.total, counts };
  }

  /** Each choice's voter count for one role, as the votes list tabs show it. */
  voterCounts(action: GatewayAction, role: VoterRole): Promise<VoteCounts> {
    return this.remembered(
      `voter-counts:${actionRef(action)}:${role}`,
      OPEN_VOTES_MS,
      async () => ({
        value: (await this.actionVoters(action, { role, limit: 1 })).counts,
        final: isClosedAction(action),
      }),
    );
  }

  /**
   * Every committee voter on one action. A committee has a few seats, so one
   * page holds every hot credential that voted; more is a broken answer.
   */
  committeeVoters(action: GatewayAction): Promise<GatewayVoter[]> {
    return this.remembered(
      `voters:${actionRef(action)}:constitutional_committee`,
      OPEN_VOTES_MS,
      async () => {
        const { rows, total } = await this.actionVoters(action, {
          role: 'constitutional_committee',
          sort: 'oldest',
        });
        if (total > rows.length)
          throw new Error('Committee voters exceed one page');
        return { value: rows, final: isClosedAction(action) };
      },
    );
  }

  /**
   * Every committee vote event on one action, in chain order. This walk stays:
   * the tally and the committee analytics need the ledger's `counted` flag,
   * which only the votes route carries, and the events are bounded by the
   * committee's few seats.
   */
  committeeVotes(action: GatewayAction): Promise<GatewayVote[]> {
    const role = 'constitutional_committee';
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
      this.part(this.committeeVotes(action)),
    ]);
    const rosterNetwork =
      network ??
      (process.env.CARDANO_NETWORK === 'mainnet' ? 'mainnet' : undefined);
    // Seats come from the committee route even when the vote list failed, so
    // an aggregate-only tally uses the gateway roster before the hardcoded one.
    const gatewayCommittee = network
      ? (
          await loadGatewayCommittees(
            this.chain,
            network,
            [at],
            (committeeVotes ?? []).map((v) => ({ vote_epoch: v.epoch })),
          )
        ).get(at)
      : undefined;
    // The gateway's committee wins; the hardcoded roster only fills an outage.
    const committeeSnapshot =
      gatewayCommittee ??
      (rosterNetwork ? hardcodedCommitteeSnapshot(rosterNetwork, at) : null);
    const committee =
      rosterNetwork && committeeSnapshot
        ? committeeContext(committeeSnapshot, rosterNetwork, at)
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
      defaults = poolDefaults(pools);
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
    const context = {
      epoch: at,
      parameters,
      ...committee,
      committeeVotesUnavailable: committeeVotes === null,
      drepDistribution: null,
      poolDistribution: null,
      aggregate,
    };
    const tally = calculateTally(
      tallyAction,
      votes,
      context,
      includeCommitteeNonVoters,
    );
    return {
      ...tallyEnvelope(tally),
      notVoted: {
        drep: {
          count: counted.drep.not_voted_count ?? null,
          lovelace: aggregate.drep.lovelace?.notVoted ?? null,
        },
        spo: {
          count: counted.spo.not_voted_count ?? null,
          lovelace: aggregate.spo.lovelace?.notVoted ?? null,
        },
      },
    };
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
