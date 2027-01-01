import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  BadRequestException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { epochCalendar } from '../common/epoch-calendar';
import { GatewayTreasuryDonations } from '../analytics/gateway-treasury-donations';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { inBatches } from '../common/in-batches';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { GatewayActions } from '../governance/gateway-actions';
import { drepIdAliases } from '../governance/timeline-aliases';
import { HandleWarmup } from '../handles/handle-warmup';
import {
  activityDelegationParameters,
  activityVoteParameters,
  GatewayActivity,
  type ActivityDelegation,
  type ActivityVote,
  type ActivityVoteParameters,
} from '../governance/gateway-activity';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import {
  readDelegationDay,
  readDelegationWindow,
  readVoteWindow,
  type DelegationView,
} from './activity-votes';
import {
  activitySourceSql,
  activityRowSql,
  activityLatestSql,
  activityEpochCountSql,
  activityGroupMembersSql,
} from './activity.sql';
import { decodeActivityCursor, encodeActivityCursor } from './activity.cursor';
import {
  readPollEvents,
  readPollWindow,
  pollEventId,
  pollRef,
  type PollEvent,
} from './gateway-poll-activity';
import { activityFiguresSql } from './activity.figures.sql';
import {
  BudgetBallotActivityReader,
  type BudgetBallotActivity,
} from '../actions-proposals/budget-ballot-activity';
import {
  TreasuryActivityReader,
  type TreasuryActivity,
} from './treasury-activity';
import {
  EarlyTreasuryActivityReader,
  type EarlyTreasuryActivity,
} from './early-treasury-activity';
import { activityFiguresSchema, activityScope } from './activity.schemas';
import type {
  ActivityFigures,
  ActivityQuery,
  ActivityGroupQuery,
} from './activity.schemas';
import {
  ACTIVITY_BALLOT_MAX,
  ACTIVITY_CATEGORIES,
  ACTIVITY_CACHE_MS,
  ACTIVITY_CACHE_ENTRIES,
  ACTIVITY_EPOCH_CACHE_MS,
  ACTIVITY_EPOCH_CACHE_ENTRIES,
  HOME_DELEGATION_MIN_ADA,
} from './activity.types';
import type {
  ActivityItem,
  ActivityPage,
  ActivityPosition,
  ActivityEpoch,
  ActivityGroupPage,
} from './activity.types';

interface CacheEntry<T> {
  expires: number;
  value: T;
}
/** Bounded TTL cache write: drop expired entries, then the oldest when full. */
function storeBounded<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttl: number,
  max: number,
) {
  const now = Date.now();
  for (const [id, entry] of cache) if (entry.expires <= now) cache.delete(id);
  if (cache.size >= max) {
    for (const oldest of cache.keys()) {
      cache.delete(oldest);
      break;
    }
  }
  cache.set(key, { expires: now + ttl, value });
}

interface QueryResult {
  items: Omit<ActivityItem, 'cursor'>[];
  updated_groups: Omit<ActivityItem, 'cursor'>[];
  count: string;
  relocated: boolean;
  has_older: boolean;
  has_newer: boolean;
  head: ActivityPosition | null;
}
/** Gateway epoch counts one feed page reads at once. */
const EPOCH_COUNT_READS = 6;
/** Every DRep vote, unfiltered: the figures count. */
const VOTES: ActivityVoteParameters = { category: 'vote' };
const DELEGATIONS: ActivityVoteParameters = { category: 'delegation' };
const delegationView = (
  query: Pick<ActivityQuery, 'minDelegationAda' | 'groupSmallDelegations'>,
): DelegationView => ({
  minimumLovelace:
    query.minDelegationAda === undefined || query.minDelegationAda === null
      ? null
      : BigInt(query.minDelegationAda),
  grouped: !!query.groupSmallDelegations,
  smallLovelace: BigInt(HOME_DELEGATION_MIN_ADA) * 1_000_000n,
});

/** The feed's delegations as the query's recordset reads them. */
const delegationRows = (rows: ActivityDelegation[]) =>
  JSON.stringify(
    rows.map((d) => ({
      id: d.id,
      drep_id: d.drep_id,
      stake_address: d.stake_address,
      timestamp: d.timestamp,
      epoch: d.epoch,
      amount_lovelace: d.amount_lovelace,
    })),
  );
const pollRows = (rows: PollEvent[]) =>
  JSON.stringify(
    rows.map((row) => ({
      kind: row.kind,
      id: pollEventId(row),
      at: row.at,
      epoch: row.epoch,
      poll: pollRef(row),
    })),
  );
const ballotRows = (rows: BudgetBallotActivity[]) =>
  JSON.stringify(
    rows.map((row) => ({
      id: row.id,
      drep_id: row.drepId,
      at: row.closesAt,
      ballot: {
        id: row.ballotId,
        title: row.title,
        href: row.cycleHref,
        voted: row.voted,
        total: row.total,
      },
    })),
  );
/** The details stay here; the query only places each row in the feed. */
const treasuryRows = (
  movements: TreasuryActivity[],
  early: EarlyTreasuryActivity[],
) =>
  JSON.stringify([
    ...movements.map(({ id, at }) => ({ kind: 'treasury_movement', id, at })),
    ...early.map(({ id, at }) => ({
      kind: 'treasury_before_governance',
      id,
      at,
    })),
  ]);
const key = (alias: string) => `(${alias}.time,${alias}.kind,${alias}.id)`;
const requested = '($4::bigint,$5::text COLLATE "C",$6::text COLLATE "C")';

@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);
  private readonly cache = new Map<
    string,
    { expires: number; value: ActivityPage }
  >();
  /** Concurrent first-page misses share one query instead of each reading the database. */
  private readonly pending = new Map<string, Promise<ActivityPage>>();
  private readonly epochCache = new Map<string, CacheEntry<ActivityEpoch>>();
  /** Concurrent readers of one view share a count, so live arrivals cost one query. */
  private readonly pendingEpochs = new Map<
    string,
    Promise<{ epoch: number; count: string }[]>
  >();
  private figuresCache: CacheEntry<ActivityFigures> | undefined;
  private readonly ballotCache = new Map<
    string,
    CacheEntry<BudgetBallotActivity[]>
  >();
  private readonly pendingBallots = new Map<
    string,
    Promise<BudgetBallotActivity[]>
  >();
  private pendingFigures:
    { epoch: number; value: Promise<ActivityFigures> } | undefined;

  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @InjectDataSource('default') private readonly source: DataSource,
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
    private readonly activity: GatewayActivity,
    private readonly gateway: GatewayActions,
    @Optional() private readonly dreps?: DrepGatewayReads,
    @Optional() private readonly treasuryDonations?: GatewayTreasuryDonations,
    @Optional() private readonly ballotReader?: BudgetBallotActivityReader,
    @Optional() private readonly handles?: HandleWarmup,
    @Optional() private readonly treasury?: TreasuryActivityReader,
    @Optional() private readonly earlyTreasury?: EarlyTreasuryActivityReader,
  ) {}

  /** Fill handles for what this page shows without making the feed wait. */
  private warmHandles(page: ActivityPage) {
    if (!this.handles) return;
    const identifiers = new Set<string>();
    for (const item of page.items) {
      if (item.drep?.id) identifiers.add(item.drep.id);
      if (item.stakeAddress) identifiers.add(item.stakeAddress);
    }
    if (identifiers.size) this.handles.warm([...identifiers]);
  }

  private calendar() {
    return epochCalendar(this.config);
  }

  /** The configured epoch clock rolls over even while the indexer or chain provider is behind. */
  private currentEpoch() {
    const [anchor, duration] = this.calendar();
    const epoch = Math.max(0, Math.floor((Date.now() - anchor) / duration));
    return { epoch, start: anchor + epoch * duration, duration };
  }

  async getFigures(): Promise<ActivityFigures> {
    const { epoch, start, duration } = this.currentEpoch();
    const cached = this.figuresCache;
    if (cached?.value.epoch === epoch && cached.expires > Date.now())
      return structuredClone(cached.value);
    if (this.pendingFigures?.epoch === epoch)
      return structuredClone(await this.pendingFigures.value);
    const end = start + duration;
    // One epoch count from the gateway; choices are not counted there, so they are unknown.
    const value = Promise.all([
      this.activity.epochVotes(epoch, VOTES),
      this.activity.epochVotes(epoch, DELEGATIONS),
    ])
      .then(async ([votes, delegations]) => {
        const [row] = await this.source.query<
          { figures: Omit<ActivityFigures, 'votes' | 'delegations'> }[]
        >(activityFiguresSql(), [
          new Date(start).toISOString(),
          new Date(end).toISOString(),
          epoch,
          votes.updatedAt,
        ]);
        return {
          ...row.figures,
          votes: { total: votes.votes, yes: null, no: null, abstain: null },
          delegations: {
            count: delegations.delegations,
            dreps: null,
            lovelace: null,
          },
        };
      })
      .then((row) => {
        const figures = activityFiguresSchema.parse(row);
        // Do not let an old request that crossed an epoch boundary replace the new epoch.
        if (this.currentEpoch().epoch === epoch) {
          this.figuresCache = {
            value: figures,
            expires: Math.min(Date.now() + ACTIVITY_CACHE_MS, start + duration),
          };
        }
        return figures;
      })
      .catch((error: unknown) => {
        if (cached?.value.epoch === epoch) return cached.value;
        throw error;
      })
      .finally(() => {
        if (this.pendingFigures?.value === value)
          this.pendingFigures = undefined;
      });
    this.pendingFigures = { epoch, value };
    return structuredClone(await value);
  }

  async getActivity(query: ActivityQuery, head = false): Promise<ActivityPage> {
    const scope = activityScope(query);
    const token = query.cursor ?? query.at;
    let position: ActivityPosition | undefined;
    if (token) {
      if (head) {
        try {
          position = decodeActivityCursor(token, `head:${scope}`);
        } catch {
          position = decodeActivityCursor(token, scope);
        }
        if (position.kind === 'delegation_group')
          throw new BadRequestException(
            'Use headCursor to poll a grouped feed',
          );
      } else position = decodeActivityCursor(token, scope);
    }
    const cip179Enabled = this.runtime.isEnabled('activity-feed-cip179');
    const cacheKey = `${this.currentEpoch().epoch}:${scope}:${query.limit}:${cip179Enabled}`;
    const cacheable = !head && !token;
    // Without an anchor, both directions open at the newest page.
    if (cacheable) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expires > Date.now())
        return structuredClone(cached.value);
      const load =
        this.pending.get(cacheKey) ??
        this.loadFirstPage(query, scope, cip179Enabled).finally(() =>
          this.pending.delete(cacheKey),
        );
      this.pending.set(cacheKey, load);
      const page = await load;
      if (!page.unavailable) this.remember(cacheKey, page);
      this.warmHandles(page);
      return structuredClone(page);
    }
    if (!head) {
      const page = await this.load(query, head, scope, position, cip179Enabled);
      this.warmHandles(page);
      return page;
    }
    // Head and figures are independent reads; run them together.
    const [page, figures] = await Promise.all([
      this.load(query, head, scope, position, cip179Enabled),
      this.getFigures().catch((): undefined => undefined),
    ]);
    if (figures) page.figures = figures;
    this.warmHandles(page);
    return page;
  }

  private async loadFirstPage(
    query: ActivityQuery,
    scope: string,
    cip179Enabled: boolean,
  ): Promise<ActivityPage> {
    const [page] = await Promise.all([
      this.load(query, false, scope, undefined, cip179Enabled),
      // Warm the shared snapshot without making the feed depend on the cards' availability.
      this.getFigures().catch(() => undefined),
    ]);
    return page;
  }

  /** Expire with the figures snapshot, but never drop to zero when it is stale or failed. */
  private pageCacheMs() {
    const left = (this.figuresCache?.expires ?? 0) - Date.now();
    return left > 0 ? Math.min(left, ACTIVITY_CACHE_MS) : ACTIVITY_CACHE_MS;
  }

  private remember(cacheKey: string, page: ActivityPage) {
    if ((this.cache.get(cacheKey)?.expires ?? 0) > Date.now()) return;
    storeBounded(
      this.cache,
      cacheKey,
      structuredClone(page),
      this.pageCacheMs(),
      ACTIVITY_CACHE_ENTRIES,
    );
  }

  private activityChainEpoch(): Promise<number | null> {
    return cachedChainEpoch(this.chain);
  }

  private async load(
    query: ActivityQuery,
    head: boolean,
    scope: string,
    position: ActivityPosition | undefined,
    cip179Enabled: boolean,
  ): Promise<ActivityPage> {
    const chainEpoch = await this.activityChainEpoch();
    const token = query.cursor ?? query.at;
    const newer = head || (!!token && query.loadDirection === 'newer');
    const anchorKey = '(a.time,a.kind,a.id)';
    const includeAnchor = query.at !== undefined;
    let eligible = 'true';
    if (head) {
      eligible = `(f.first_time,f.first_kind,f.first_id) > ${requested} AND (f.first_time,f.first_kind,f.first_id) <= (SELECT time,kind,id FROM head_bound)`;
    } else if (position) {
      eligible = `${key('f')} ${newer ? '>' : '<'} ${anchorKey} OR (${key('f')} = ${anchorKey} AND (${includeAnchor} OR ${anchorKey} <> ${requested}))`;
    }
    // Head windows are bounded in raw events, so updating one group cannot lose arrivals.
    // Pages read a bounded window: their rows, the anchor and one row past each edge.
    const window = {
      grouped: query.groupSmallDelegations,
      position: !!position,
      older: newer ? 2 : query.limit + 1,
      newer: newer ? query.limit + 2 : position ? 2 : null,
    };
    const voteFilter =
      !query.category || query.category.includes('va')
        ? activityVoteParameters(query)
        : null;
    const delegationFilter = this.delegationFilter(query);
    const since = position ? Number(position.time) : null;
    const reads = {
      older: window.older,
      newer: window.newer,
    };
    const pollsEnabled =
      cip179Enabled &&
      !query.action &&
      !query.type &&
      (!query.category || query.category.includes('p'));
    const ballotsEnabled =
      !query.action &&
      !query.type &&
      (!query.category || query.category.includes('b'));
    // No donation, treasury contract or payment before governance belongs to a kind, DRep or action.
    const unfiltered =
      !query.drep &&
      !query.action &&
      !query.type &&
      (!query.category || query.category.length === ACTIVITY_CATEGORIES.length);
    const [
      windowed,
      delegations,
      donationSnapshot,
      polls,
      latestPolls,
      ballots,
      treasury,
      early,
    ] = await Promise.all([
      voteFilter
        ? readVoteWindow(this.activity, voteFilter, { head, since, ...reads })
        : [],
      delegationFilter
        ? readDelegationWindow(
            this.activity,
            delegationFilter,
            { head, since, ...reads },
            delegationView(query),
          ).catch((error: unknown): null => {
            // A busy DRep's delegation page can exceed the gateway's read budget.
            // Pages still show the other sources; head polls must not move the
            // watermark past delegations they could not read.
            if (head || !(error instanceof ServiceUnavailableException))
              throw error;
            return null;
          })
        : [],
      unfiltered ? this.treasuryDonations?.recent() : null,
      pollsEnabled
        ? readPollWindow(
            this.chain,
            query.drep,
            position,
            reads.older,
            reads.newer,
            head,
          )
        : ([] as PollEvent[]),
      pollsEnabled && !head && position
        ? readPollWindow(this.chain, query.drep, undefined, 1, null, false)
        : ([] as PollEvent[]),
      ballotsEnabled && this.ballotReader
        ? // Off-chain ballots are enrichment; their failure leaves the feed intact.
          this.ballots(this.ballotReader, query.drep).catch(
            (error: unknown): null => {
              const reason = error instanceof Error ? error.message : 'unknown';
              this.logger.warn(
                `Pulse served without Ekklesia ballots: ${reason}`,
              );
              return null;
            },
          )
        : null,
      unfiltered && this.treasury
        ? this.treasury.read()
        : ([] as TreasuryActivity[]),
      unfiltered && this.earlyTreasury
        ? position && !head
          ? this.earlyTreasury.read()
          : this.earlyTreasury.known()
        : ([] as EarlyTreasuryActivity[]),
    ]);
    // Ballot rows follow the poll parameters, whose count depends on the page kind.
    const ballotParameter = ballots
      ? 16 + (pollsEnabled ? (head ? 1 : 2) : 0)
      : null;
    // Treasury rows come last of all.
    const treasuryParameter =
      treasury.length + early.length
        ? 16 + (pollsEnabled ? (head ? 1 : 2) : 0) + (ballots ? 1 : 0)
        : null;
    const treasuryDetails = new Map(
      treasury.map((row) => [row.id, row.treasury]),
    );
    const earlyDetails = new Map(
      early.map((row) => [row.id, row.beforeGovernance]),
    );
    // A contract gives money back by donating it, which is one event and not two.
    const donations = (donationSnapshot?.rows ?? []).filter(
      ({ transaction }) => !treasuryDetails.has(`returned:${transaction}`),
    );
    const sql = `${activitySourceSql(head, window, !!query.drep, pollsEnabled, ballotParameter, treasuryParameter)},
      anchor AS (SELECT * FROM feed WHERE ${key('feed')} >= ${requested} ORDER BY time,kind,id LIMIT 1),
      head_batch AS (SELECT * FROM filtered WHERE ${key('filtered')} > ${requested} ORDER BY time,kind,id LIMIT $7),
      head_bound AS (SELECT * FROM head_batch ORDER BY time DESC,kind DESC,id DESC LIMIT 1),
      eligible AS (SELECT f.* FROM feed f ${!head && position ? 'CROSS JOIN anchor a' : ''} WHERE ${eligible}),
      selected AS (SELECT * FROM eligible ORDER BY time ${newer ? 'ASC' : 'DESC'},kind ${newer ? 'ASC' : 'DESC'},id ${newer ? 'ASC' : 'DESC'} LIMIT $7),
      changed AS (SELECT f.* FROM feed f WHERE ${head && query.groupSmallDelegations} AND f.kind='delegation_group'
        AND (f.first_time,f.first_kind,f.first_id) <= ${requested}
        AND EXISTS (SELECT 1 FROM head_batch b WHERE b.kind='delegation' AND to_char(b.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')=f.id)),
      oldest AS (SELECT * FROM selected ORDER BY time,kind,id LIMIT 1),
      newest AS (SELECT * FROM selected ORDER BY time DESC,kind DESC,id DESC LIMIT 1)
      SELECT
        COALESCE((SELECT jsonb_agg(${activityRowSql} ORDER BY r.time DESC,r.kind DESC,r.id DESC) FROM selected r),'[]') AS items,
        COALESCE((SELECT jsonb_agg(${activityRowSql} ORDER BY r.time DESC,r.kind DESC,r.id DESC) FROM changed r),'[]') AS updated_groups,
        (SELECT count(*) FROM ${head ? `feed f WHERE (f.first_time,f.first_kind,f.first_id) > ${requested}` : 'selected'})::text AS count,
        ${!!position && !head} AND NOT EXISTS (SELECT 1 FROM feed WHERE ${key('feed')} = ${requested}) AS relocated,
        EXISTS (SELECT 1 FROM feed f, oldest o WHERE ${key('f')} < ${key('o')}) AS has_older,
        EXISTS (SELECT 1 FROM feed f, newest n WHERE ${key('f')} > ${key('n')}) AS has_newer,
        (SELECT jsonb_build_object('time',time::text,'kind',kind,'id',id) FROM ${head ? 'head_bound' : `(${activityLatestSql(!!query.drep, pollsEnabled, ballotParameter, treasuryParameter)}) latest`}) AS head`;
    const parameters = [
      this.calendar(),
      query.minDelegationAda ?? null,
      query.groupSmallDelegations,
      position?.time ?? null,
      position?.kind ?? null,
      position?.id ?? null,
      query.limit,
      chainEpoch,
      query.category ?? null,
      query.type ?? null,
      query.drep ? drepIdAliases(query.drep) : null,
      query.action ?? null,
    ];
    const rows = await this.source.query<QueryResult[]>(sql, [
      ...parameters,
      JSON.stringify(await this.describeVotes(windowed, chainEpoch)),
      delegationRows(delegations ?? []),
      JSON.stringify(
        donations.map((donation) => ({
          id: donation.transaction,
          timestamp: donation.occurredAt,
          epoch: donation.epoch,
          lovelace: donation.amount,
        })),
      ),
      ...(pollsEnabled
        ? [
            pollRows(polls),
            ...(!head ? [pollRows(position ? latestPolls : polls)] : []),
          ]
        : []),
      ...(ballots ? [ballotRows(ballots)] : []),
      ...(treasuryParameter === null ? [] : [treasuryRows(treasury, early)]),
    ]);
    const row = rows[0];
    for (const item of row.items) {
      if (item.kind === 'treasury_movement')
        item.treasury = treasuryDetails.get(item.id);
      if (item.kind === 'treasury_before_governance')
        item.beforeGovernance = earlyDetails.get(item.id);
    }
    await this.resolveNames([...row.items, ...row.updated_groups]);
    const withCursor = (item: Omit<ActivityItem, 'cursor'>): ActivityItem => ({
      ...item,
      cursor: encodeActivityCursor(
        { time: item.time, kind: item.kind, id: item.id },
        scope,
      ),
    });
    const items = row.items.map(withCursor);
    const watermark = row.head ?? (head ? position : null);
    const page: ActivityPage = {
      chainEpoch,
      items,
      updatedGroups: row.updated_groups.map(withCursor),
      count: Number(row.count),
      relocated: row.relocated,
      nextCursor:
        !head && row.has_older ? (items.at(-1)?.cursor ?? null) : null,
      prevCursor: !head && row.has_newer ? (items[0]?.cursor ?? null) : null,
      headCursor: watermark
        ? encodeActivityCursor(watermark, `head:${scope}`)
        : null,
      ...(delegations === null
        ? { unavailable: ['delegations' as const] }
        : {}),
    };
    const epochs = [
      ...new Set(
        [...items, ...page.updatedGroups]
          .map((item) => item.epoch)
          .filter((epoch): epoch is number => epoch !== null),
      ),
    ];
    try {
      const summaries = await this.epochSummaries(
        epochs,
        scope,
        parameters,
        chainEpoch,
        voteFilter,
        delegationFilter,
        pollsEnabled ? { drep: query.drep } : null,
      );
      // Donations, ballots and treasury rows are fed as JSON, outside the SQL epoch summaries.
      const suppliedCounts = new Map<number, number>();
      const [anchor, duration] = this.calendar();
      for (const epoch of [
        ...donations.map((donation) => donation.epoch),
        ...[
          ...(ballots ?? []).map(({ closesAt }) => closesAt),
          ...treasury.map(({ at }) => at),
          ...early.map(({ at }) => at),
        ].map((at) => Math.floor((Date.parse(at) - anchor) / duration)),
      ])
        suppliedCounts.set(epoch, (suppliedCounts.get(epoch) ?? 0) + 1);
      page.epochs = summaries.map((summary) => ({
        ...summary,
        count: summary.count + (suppliedCounts.get(summary.epoch) ?? 0),
      }));
    } catch (error) {
      // A missing whole-epoch count does not invalidate the page's events.
      if (!(error instanceof ServiceUnavailableException)) throw error;
    }
    return page;
  }

  /** Frozen ballots change only at a freeze; head polls share one read per DRep view. */
  private async ballots(
    reader: BudgetBallotActivityReader,
    drep: string | undefined,
  ) {
    const cacheKey = drep ?? '';
    const cached = this.ballotCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;
    const pending = this.pendingBallots.get(cacheKey);
    if (pending !== undefined) return pending;
    const load = reader
      .read(drep, ACTIVITY_BALLOT_MAX + 1)
      .then((rows) => {
        if (rows.length > ACTIVITY_BALLOT_MAX)
          throw new ServiceUnavailableException(
            'More Ekklesia ballot entries than one feed read allows.',
          );
        storeBounded(
          this.ballotCache,
          cacheKey,
          rows,
          ACTIVITY_EPOCH_CACHE_MS,
          ACTIVITY_EPOCH_CACHE_ENTRIES,
        );
        return rows;
      })
      .finally(() => this.pendingBallots.delete(cacheKey));
    this.pendingBallots.set(cacheKey, load);
    return load;
  }

  /** Gateway filter of the feed's delegations, or null when the query shows none. */
  private delegationFilter(
    query: Pick<ActivityQuery, 'category' | 'drep' | 'action' | 'type'>,
  ): ActivityVoteParameters | null {
    if (query.category && !query.category.includes('d')) return null;
    return activityDelegationParameters(query);
  }

  private async resolveNames(items: Omit<ActivityItem, 'cursor'>[]) {
    if (!this.dreps) return;
    const ids = items.flatMap((item) => (item.drep ? [item.drep.id] : []));
    if (!ids.length) return;
    const names = await this.dreps
      .names(ids)
      .catch(() => new Map<string, null>());
    for (const item of items) {
      if (item.drep) item.drep.name = names.get(item.drep.id) ?? item.drep.name;
    }
  }

  /** The action behind each vote, from the gateway; an unread action leaves its fields empty. */
  private async describeVotes(
    votes: ActivityVote[],
    chainEpoch: number | null,
  ) {
    if (!votes.length) return [];
    const actions = await readActionSummaries(
      this.gateway,
      votes.map((v) => v.ref),
      chainEpoch,
    ).catch(() => new Map<string, never>());
    return votes.map((v) => {
      const action = actions.get(v.ref);
      return {
        id: v.id,
        voter: v.voter,
        proposal_id: v.proposal_id,
        vote: v.vote,
        block_time: v.block_time,
        epoch: v.epoch,
        anchor_url: v.anchor_url,
        anchor_hash: v.anchor_hash,
        governance_type: action?.governanceType ?? v.governance_type,
        title: action?.title ?? null,
        expiration_epoch: action?.expirationEpoch ?? null,
        ratified_epoch: action?.ratifiedEpoch ?? null,
        enacted_epoch: action?.enactedEpoch ?? null,
        dropped_epoch: action?.droppedEpoch ?? null,
        expired_epoch: action?.expiredEpoch ?? null,
      };
    });
  }

  private async epochSummaries(
    epochs: number[],
    scope: string,
    parameters: unknown[],
    chainEpoch: number | null,
    voteFilter: ActivityVoteParameters | null,
    delegationFilter: ActivityVoteParameters | null,
    pollFilter: { drep?: string } | null = null,
  ): Promise<ActivityEpoch[]> {
    const [anchor, duration] = this.calendar();
    const { epoch: current } = this.currentEpoch();
    const closed = (epoch: number) => epoch < (chainEpoch ?? current);
    const summaries = new Map<number, ActivityEpoch>();
    const missing: number[] = [];
    for (const epoch of epochs) {
      const cached = this.epochCache.get(`${scope}:${epoch}`);
      if (closed(epoch) && cached && cached.expires > Date.now())
        summaries.set(epoch, cached.value);
      else missing.push(epoch);
    }
    if (missing.length) {
      missing.sort((a, b) => a - b);
      const key = `${scope}:${missing.join(',')}`;
      const load =
        this.pendingEpochs.get(key) ??
        this.source
          .query<{ epoch: number; count: string }[]>(activityEpochCountSql(), [
            ...parameters,
            missing,
          ])
          .finally(() => this.pendingEpochs.delete(key));
      this.pendingEpochs.set(key, load);
      // Votes and delegations per epoch are the gateway's raw counts under the
      // same filter; a page can span many epochs, so read a few at a time.
      const voteCounts = new Map<number, number>();
      const count = (epoch: number, n: number) =>
        voteCounts.set(epoch, (voteCounts.get(epoch) ?? 0) + n);
      const [rows] = await Promise.all([
        load,
        voteFilter &&
          inBatches(missing, EPOCH_COUNT_READS, async (epoch) => {
            const counted = await this.activity.epochVotes(epoch, voteFilter);
            count(epoch, counted.votes);
          }),
        delegationFilter &&
          inBatches(missing, EPOCH_COUNT_READS, async (epoch) => {
            const counted = await this.activity.epochVotes(
              epoch,
              delegationFilter,
            );
            count(epoch, counted.delegations);
          }),
        pollFilter &&
          inBatches(missing, EPOCH_COUNT_READS, async (epoch) => {
            const start = Math.ceil((anchor + epoch * duration) / 1000);
            const end = Math.ceil((anchor + (epoch + 1) * duration) / 1000);
            const polls = await readPollEvents(
              this.chain,
              { order: 'asc', at: start, drep: pollFilter.drep },
              (_, time) => time >= end,
            );
            count(epoch, polls.filter((row) => row.epoch === epoch).length);
          }),
      ]);
      for (const row of rows) {
        const start = anchor + row.epoch * duration;
        const value: ActivityEpoch = {
          epoch: row.epoch,
          start: new Date(start).toISOString(),
          end: new Date(start + duration).toISOString(),
          count: Number(row.count) + (voteCounts.get(row.epoch) ?? 0),
        };
        summaries.set(row.epoch, value);
        if (closed(row.epoch))
          storeBounded(
            this.epochCache,
            `${scope}:${row.epoch}`,
            value,
            ACTIVITY_EPOCH_CACHE_MS,
            ACTIVITY_EPOCH_CACHE_ENTRIES,
          );
      }
    }
    return [...summaries.values()]
      .sort((a, b) => b.epoch - a.epoch)
      .map((summary) => structuredClone(summary));
  }

  async getGroupMembers(
    day: string,
    query: ActivityGroupQuery,
  ): Promise<ActivityGroupPage> {
    const feedQuery: ActivityQuery = {
      ...query,
      category: ['d'],
      groupSmallDelegations: true,
      loadDirection: 'older',
    };
    const scope = `members:${day}:${activityScope(feedQuery)}`;
    const position = query.cursor
      ? decodeActivityCursor(query.cursor, scope)
      : undefined;
    if (position && position.kind !== 'delegation')
      throw new BadRequestException('Invalid member cursor');
    const delegationFilter = this.delegationFilter(feedQuery);
    const delegations = delegationFilter
      ? await readDelegationDay(
          this.activity,
          delegationFilter,
          day,
          position ? { time: Number(position.time), id: position.id } : null,
          query.limit + 1,
          delegationView(feedQuery),
        )
      : [];
    const rows = await this.source.query<Omit<ActivityItem, 'cursor'>[]>(
      activityGroupMembersSql(),
      [
        this.calendar(),
        query.minDelegationAda ?? null,
        true,
        position?.time ?? null,
        position?.kind ?? null,
        position?.id ?? null,
        query.limit,
        null,
        ['d'],
        null,
        query.drep ? drepIdAliases(query.drep) : null,
        null,
        day,
        delegationRows(delegations),
      ],
    );
    await this.resolveNames(rows.slice(0, query.limit));
    const items = rows.slice(0, query.limit).map((item) => ({
      ...item,
      cursor: encodeActivityCursor(
        { time: item.time, kind: item.kind, id: item.id },
        scope,
      ),
    }));
    return {
      items,
      nextCursor: rows.length > query.limit ? items.at(-1).cursor : null,
    };
  }
}
