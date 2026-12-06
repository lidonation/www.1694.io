import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  cachedChainEpoch,
  PROFILE_SHARED_CACHE_MS,
} from '../governance/profile-metrics';
import { getVoteFreshness } from '../governance/vote-freshness';
import {
  activitySourceSql,
  activityRowSql,
  activityLatestSql,
  activityEpochCountSql,
  activityGroupMembersSql,
} from './activity.sql';
import { decodeActivityCursor, encodeActivityCursor } from './activity.cursor';
import { activityFiguresSql } from './activity.figures.sql';
import { activityFiguresSchema, activityScope } from './activity.schemas';
import type {
  ActivityFigures,
  ActivityQuery,
  ActivityGroupQuery,
} from './activity.schemas';
import {
  ACTIVITY_CACHE_MS,
  ACTIVITY_CACHE_ENTRIES,
  ACTIVITY_EPOCH_DURATION_MS,
  ACTIVITY_EPOCH_CACHE_MS,
  ACTIVITY_EPOCH_CACHE_ENTRIES,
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
const key = (alias: string) => `(${alias}.time,${alias}.kind,${alias}.id)`;
const requested = '($4::bigint,$5::text COLLATE "C",$6::text COLLATE "C")';

@Injectable()
export class ActivityService {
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
  private gatewayTipRetryAt = 0;
  private figuresCache: CacheEntry<ActivityFigures> | undefined;
  private pendingFigures:
    { epoch: number; value: Promise<ActivityFigures> } | undefined;

  constructor(
    @InjectDataSource('default') private readonly source: DataSource,
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
  ) {}

  private epochAnchor() {
    return this.config.get<string>('CARDANO_EPOCH_ANCHOR_MS', '1506203091000');
  }

  /** The configured epoch clock rolls over even while the indexer or chain provider is behind. */
  private currentEpoch() {
    const anchor = Number(this.epochAnchor());
    const epoch = Math.max(
      0,
      Math.floor((Date.now() - anchor) / ACTIVITY_EPOCH_DURATION_MS),
    );
    return { epoch, start: anchor + epoch * ACTIVITY_EPOCH_DURATION_MS };
  }

  async getFigures(): Promise<ActivityFigures> {
    const { epoch, start } = this.currentEpoch();
    const cached = this.figuresCache;
    if (cached?.value.epoch === epoch && cached.expires > Date.now())
      return structuredClone(cached.value);
    if (this.pendingFigures?.epoch === epoch)
      return structuredClone(await this.pendingFigures.value);
    const value = this.source
      .query<{ figures: ActivityFigures }[]>(activityFiguresSql(this.source), [
        new Date(start).toISOString(),
        new Date(start + ACTIVITY_EPOCH_DURATION_MS).toISOString(),
        epoch,
      ])
      .then(([row]) => {
        const figures = activityFiguresSchema.parse(row.figures);
        // Do not let an old request that crossed an epoch boundary replace the new epoch.
        if (this.currentEpoch().epoch === epoch) {
          this.figuresCache = {
            value: figures,
            expires: Math.min(
              Date.now() + ACTIVITY_CACHE_MS,
              start + ACTIVITY_EPOCH_DURATION_MS,
            ),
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
    const cacheKey = `${this.currentEpoch().epoch}:${scope}:${query.limit}`;
    const cacheable = !head && !token;
    // Without an anchor, both directions open at the newest page.
    if (cacheable) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expires > Date.now())
        return structuredClone(cached.value);
      const load =
        this.pending.get(cacheKey) ??
        this.loadFirstPage(query, scope).finally(() =>
          this.pending.delete(cacheKey),
        );
      this.pending.set(cacheKey, load);
      const page = await load;
      this.remember(cacheKey, page);
      return structuredClone(page);
    }
    if (!head) return this.load(query, head, scope, position);
    // Head and figures are independent reads; run them together.
    const [page, figures] = await Promise.all([
      this.load(query, head, scope, position),
      this.getFigures(),
    ]);
    page.figures = figures;
    return page;
  }

  private async loadFirstPage(
    query: ActivityQuery,
    scope: string,
  ): Promise<ActivityPage> {
    const [page] = await Promise.all([
      this.load(query, false, scope, undefined),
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

  private async activityChainEpoch(): Promise<number | null> {
    if (
      process.env.CARDANO_NETWORK !== 'preview' ||
      process.env.GOVERNANCE_TIP_GATEWAY !== 'true'
    ) {
      return (await getVoteFreshness(this.source, this.chain)).chainEpoch;
    }
    // Head polling bypasses the feed cache; bound retries on a failed tip.
    if (Date.now() < this.gatewayTipRetryAt) return null;
    const epoch = await cachedChainEpoch(this.chain);
    if (epoch === null)
      this.gatewayTipRetryAt = Date.now() + PROFILE_SHARED_CACHE_MS;
    return epoch;
  }

  private async load(
    query: ActivityQuery,
    head: boolean,
    scope: string,
    position: ActivityPosition | undefined,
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
    const sql = `${activitySourceSql(this.source, head, window, !!query.type, !!query.drep)},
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
        COALESCE((SELECT jsonb_agg(${activityRowSql} ORDER BY r.time DESC,r.kind DESC,r.id DESC) FROM selected r LEFT JOIN dreps d ON d.drep_id=r.drep_id),'[]') AS items,
        COALESCE((SELECT jsonb_agg(${activityRowSql} ORDER BY r.time DESC,r.kind DESC,r.id DESC) FROM changed r LEFT JOIN dreps d ON d.drep_id=r.drep_id),'[]') AS updated_groups,
        (SELECT count(*) FROM ${head ? `feed f WHERE (f.first_time,f.first_kind,f.first_id) > ${requested}` : 'selected'})::text AS count,
        ${!!position && !head} AND NOT EXISTS (SELECT 1 FROM feed WHERE ${key('feed')} = ${requested}) AS relocated,
        EXISTS (SELECT 1 FROM feed f, oldest o WHERE ${key('f')} < ${key('o')}) AS has_older,
        EXISTS (SELECT 1 FROM feed f, newest n WHERE ${key('f')} > ${key('n')}) AS has_newer,
        (SELECT jsonb_build_object('time',time::text,'kind',kind,'id',id) FROM ${head ? 'head_bound' : `(${activityLatestSql(this.source, !!query.type, !!query.drep)}) latest`}) AS head`;
    const parameters = [
      this.epochAnchor(),
      query.minDelegationAda ?? null,
      query.groupSmallDelegations,
      position?.time ?? null,
      position?.kind ?? null,
      position?.id ?? null,
      query.limit,
      chainEpoch,
      query.category ?? null,
      query.type ?? null,
      query.drep ?? null,
      query.action ?? null,
    ];
    const rows = await this.source.query<QueryResult[]>(sql, parameters);
    const row = rows[0];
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
    };
    const epochs = [
      ...new Set(
        [...items, ...page.updatedGroups]
          .map((item) => item.epoch)
          .filter((epoch): epoch is number => epoch !== null),
      ),
    ];
    page.epochs = await this.epochSummaries(
      epochs,
      scope,
      parameters,
      chainEpoch,
    );
    return page;
  }

  private async epochSummaries(
    epochs: number[],
    scope: string,
    parameters: unknown[],
    chainEpoch: number | null,
  ): Promise<ActivityEpoch[]> {
    const anchor = Number(parameters[0]);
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
          .query<{ epoch: number; count: string }[]>(
            activityEpochCountSql(this.source),
            [...parameters, missing],
          )
          .finally(() => this.pendingEpochs.delete(key));
      this.pendingEpochs.set(key, load);
      for (const row of await load) {
        const start = anchor + row.epoch * ACTIVITY_EPOCH_DURATION_MS;
        const value: ActivityEpoch = {
          epoch: row.epoch,
          start: new Date(start).toISOString(),
          end: new Date(start + ACTIVITY_EPOCH_DURATION_MS).toISOString(),
          count: Number(row.count),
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
    const rows = await this.source.query<Omit<ActivityItem, 'cursor'>[]>(
      activityGroupMembersSql(this.source),
      [
        this.epochAnchor(),
        query.minDelegationAda ?? null,
        true,
        position?.time ?? null,
        position?.kind ?? null,
        position?.id ?? null,
        query.limit,
        null,
        ['d'],
        null,
        query.drep ?? null,
        null,
        day,
      ],
    );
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
