import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { getVoteFreshness } from '../governance/vote-freshness';
import {
  activitySourceSql,
  activityRowSql,
  activityLatestSql,
} from './activity.sql';
import { decodeActivityCursor, encodeActivityCursor } from './activity.cursor';
import { activityScope } from './activity.schemas';
import type { ActivityQuery } from './activity.schemas';
import { ACTIVITY_CACHE_MS, ACTIVITY_CACHE_ENTRIES } from './activity.types';
import type {
  ActivityItem,
  ActivityPage,
  ActivityPosition,
} from './activity.types';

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
  constructor(
    @InjectDataSource('default') private readonly source: DataSource,
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
  ) {}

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
    const cacheKey = `${scope}:${query.limit}`;
    const cacheable = !head && !token;
    // Without an anchor, both directions open at the newest page.
    if (cacheable) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expires > Date.now())
        return structuredClone(cached.value);
      const load =
        this.pending.get(cacheKey) ??
        this.load(query, head, scope, position).finally(() =>
          this.pending.delete(cacheKey),
        );
      this.pending.set(cacheKey, load);
      const page = await load;
      this.remember(cacheKey, page);
      return structuredClone(page);
    }
    return this.load(query, head, scope, position);
  }

  private remember(cacheKey: string, page: ActivityPage) {
    if ((this.cache.get(cacheKey)?.expires ?? 0) > Date.now()) return;
    for (const [id, entry] of this.cache)
      if (entry.expires <= Date.now()) this.cache.delete(id);
    if (this.cache.size >= ACTIVITY_CACHE_ENTRIES) {
      for (const oldest of this.cache.keys()) {
        this.cache.delete(oldest);
        break;
      }
    }
    this.cache.set(cacheKey, {
      expires: Date.now() + ACTIVITY_CACHE_MS,
      value: structuredClone(page),
    });
  }

  private async load(
    query: ActivityQuery,
    head: boolean,
    scope: string,
    position: ActivityPosition | undefined,
  ): Promise<ActivityPage> {
    const { chainEpoch } = await getVoteFreshness(this.source, this.chain);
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
    const sql = `${activitySourceSql(this.source, head, window)},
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
        (SELECT jsonb_build_object('time',time::text,'kind',kind,'id',id) FROM ${head ? 'head_bound' : `(${activityLatestSql(this.source)}) latest`}) AS head`;
    const rows = await this.source.query<QueryResult[]>(sql, [
      this.config.get<string>('CARDANO_EPOCH_ANCHOR_MS', '1506203091000'),
      query.minDelegationAda ?? null,
      query.groupSmallDelegations,
      position?.time ?? null,
      position?.kind ?? null,
      position?.id ?? null,
      query.limit,
      chainEpoch,
    ]);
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
    return page;
  }
}
