import 'reflect-metadata';
import {
  vi,
  afterEach,
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import type { ActivityPage } from '../src/activity/activity.types';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { VOTE_FRESHNESS_SQL } from '../src/governance/vote-freshness';
import { timelineVoteReferenceSql } from '../src/governance/timeline.queries';
import { ActivityService } from '../src/activity/activity.service';
import { ActivityController } from '../src/activity/activity.controller';
import {
  activityPageSchema,
  activityQuerySchema,
} from '../src/activity/activity.schemas';
import {
  encodeActivityCursor,
  decodeActivityCursor,
} from '../src/activity/activity.cursor';
import { DrepTimelineEvent } from '../src/entities/governance/drep-timeline-event.entity';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createValidationTestApp } from './helpers/validation-test-app';

/** Run against a disposable database. All fixture tables are connection-local TEMP tables. */
describe('site-wide activity over PostgreSQL and HTTP', () => {
  let source: DataSource;
  let service: ActivityService;
  let app: INestApplication;
  const q = (input: Record<string, unknown> = {}) =>
    activityQuerySchema.parse(input);
  /** Every page read here must also satisfy the exported response schema. */
  const checked = async (page: Promise<ActivityPage>) => {
    const value = await page;
    activityPageSchema.parse(value);
    return value;
  };
  const feed = (input: Record<string, unknown> = {}) =>
    checked(service.getActivity(q(input)));
  const head = (cursor: string, input: Record<string, unknown> = {}) =>
    checked(service.getActivity(q({ ...input, cursor }), true));
  const ids = (items: { kind: string; id: string }[]) =>
    items.map((i) => `${i.kind}:${i.id}`);
  /** Feed SQL only: the shared 60-second freshness reader may refresh between calls. */
  const feedCalls = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter(([sql]) => sql !== VOTE_FRESHNESS_SQL) as [
      string,
      unknown[],
    ][];
  const makeService = () =>
    new ActivityService(source, new ConfigService(), {
      getLatestBlock: vi.fn().mockResolvedValue({ epoch: 650 }),
    } as unknown as BlockfrostService);
  beforeAll(async () => {
    if (!process.env.ACTIVITY_TEST_DATABASE_URL)
      throw new Error(
        'Set ACTIVITY_TEST_DATABASE_URL to an isolated PostgreSQL database',
      );
    source = new DataSource({
      type: 'postgres',
      url: process.env.ACTIVITY_TEST_DATABASE_URL,
      entities: [DrepTimelineEvent],
      extra: { max: 1 },
    });
    await source.initialize();
    await source.query(`
      CREATE TEMP TABLE sync_state (key text,updated_at timestamptz,last_processed_id bigint);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY,metadata jsonb);
      CREATE TEMP TABLE proposals (id text PRIMARY KEY,tx_hash text,governance_type text,expiration_epoch int,ratified_epoch int,enacted_epoch int,dropped_epoch int,expired_epoch int);
      CREATE TEMP TABLE proposal_metadata (proposal_id text,hash text,json_metadata jsonb);
      CREATE TEMP TABLE proposal_votes (id bigint,proposal_id text,voter text,voter_role text,vote text,block_time timestamptz,anchor_url text,anchor_hash text);
      CREATE TEMP TABLE signature (id int,"drepId" int,"voterId" text,drep_bech32 text);
      CREATE TEMP TABLE note (id int,"drepId" int,title text,content text,visibility text,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE drep_timeline_event (id bigint,event_type text,timestamp timestamptz,epoch int,drep_id text,stake_address text,metadata jsonb);
    `);
  });
  beforeEach(async () => {
    await source.query(`TRUNCATE dreps,proposals,proposal_metadata,proposal_votes,signature,note,drep_timeline_event;
      INSERT INTO dreps VALUES ('drep1','{"json_metadata":{"body":{"givenName":{"@value":"Alice"}}}}'),('drep2',null);
      INSERT INTO proposals (id,tx_hash,governance_type) VALUES ('action1','tx1','InfoAction');
      INSERT INTO proposal_metadata VALUES ('action1','hash1','{"body":{"title":"Action title"}}');
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) VALUES (1,'action1','drep1','drep','yes','2026-11-25T10:00:00.000002Z'),(2,'action1','drep2','drep','no','2026-11-25T10:00:00.000001Z'),(3,'action1','pool1','spo','abstain','2026-11-25T11:00:00Z');
      INSERT INTO signature VALUES (1,1,'drep1','drep1'),(2,1,'drep1','drep1');
      INSERT INTO note VALUES
        (1,1,'Public','<p>First line</p>'||repeat('x',500)||'secret body','everyone','2026-11-25T10:00:00.000001Z','2026-11-25T12:00:00Z',null),
        (2,1,'Private','secret body','myself','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null),
        (3,1,'Draft','secret body','draft','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null),
        (4,1,'Deleted','secret body','everyone','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',now()),
        (5,1,'Delegators','secret body','delegators','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null);
      INSERT INTO drep_timeline_event VALUES
        (1,'delegation','2026-11-25T10:00:00.000001Z',650,'drep2','stake1','{"total_stake":"500000000"}'),
        (2,'delegation','2026-11-25T09:59:59Z',650,'drep1','stake2','{"total_stake":"499990000"}'),
        (3,'delegation','2026-11-24T23:59:59Z',650,'drep2','stake3','{"total_stake":"1000000"}'),
        (4,'undelegation','2026-11-25T11:00:00Z',650,'drep2','stake4','{"total_stake":"900000000"}');
    `);
    service = makeService();
    app = await createValidationTestApp(ActivityController, [
      { provide: ActivityService, useValue: service },
    ]);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app?.close();
  });
  afterAll(async () => {
    await source?.destroy();
  });

  it('returns public mixed events, exact microseconds, names and canonical payloads', async () => {
    const page = await feed();
    expect(ids(page.items)).toEqual([
      'vote:1',
      'vote:2',
      'note:1',
      'delegation:1',
      'delegation:2',
      'delegation:3',
    ]);
    expect(page.items[0]).toMatchObject({
      drep: { id: 'drep1', name: 'Alice' },
      vote: 'yes',
      action: { id: 'action1', title: 'Action title', type: 'InfoAction' },
      timestamp: '2026-11-25T10:00:00.000002Z',
    });
    expect(page.items[1].drep).toEqual({ id: 'drep2', name: null });
    expect(page.items.find((i) => i.kind === 'note')).toMatchObject({
      id: '1',
      title: 'Public',
    });
    expect(JSON.stringify(page)).not.toContain('secret body');
    expect(page.items.find((i) => i.kind === 'delegation')).toMatchObject({
      amountAda: '500.000000',
      stakeAddress: 'stake1',
      epoch: 650,
    });
  });
  it('returns Timeline vote references, bounded note previews and the chain epoch over HTTP', async () => {
    await source.query(`
      UPDATE proposal_votes SET anchor_url='https://example.test/rationale',anchor_hash='anchor-hash' WHERE id=1;
      UPDATE proposals SET ratified_epoch=649;
      UPDATE note SET content='<p>First line</p>'||repeat('x',500)||'private-tail' WHERE id=1;
    `);
    const response = await request(app.getHttpServer() as Server)
      .get('/misc/activity?limit=100')
      .expect(200);
    const body = response.body as ActivityPage;
    expect(activityPageSchema.parse(body)).toEqual(body);
    expect(body.chainEpoch).toBe(650);
    expect(
      body.items.find((item) => item.id === '1' && item.kind === 'vote'),
    ).toMatchObject({
      action: { status: 'ratified' },
      rationale: {
        url: 'https://example.test/rationale',
        hash: 'anchor-hash',
      },
    });
    const without = body.items.find(
      (item) => item.id === '2' && item.kind === 'vote',
    );
    expect(without?.action?.status).toBe('ratified');
    expect(without?.rationale ?? null).toBeNull();
    const note = body.items.find((item) => item.kind === 'note');
    expect(note?.preview).toBe('First line' + 'x'.repeat(270));
    expect(note).not.toHaveProperty('content');
    expect(JSON.stringify(body)).not.toContain('private-tail');
    for (const item of body.items) expect(item).not.toHaveProperty('body');
    expect(
      body.items.filter((item) => item.kind === 'note').map((item) => item.id),
    ).toEqual(['1']);
  });
  it('uses the Timeline action-status precedence and preserves unknown references', async () => {
    const anchor = (await feed()).items[0].cursor;
    for (const [fields, status] of [
      [
        'enacted_epoch=649,ratified_epoch=648,dropped_epoch=647,expired_epoch=646',
        'enacted',
      ],
      ['ratified_epoch=648,dropped_epoch=647,expired_epoch=646', 'ratified'],
      ['dropped_epoch=647,expired_epoch=646', 'dropped'],
      ['expired_epoch=646', 'expired'],
      ['expiration_epoch=650', 'voting_open'],
      ['expiration_epoch=649', 'unknown'],
    ]) {
      await source.query(
        `UPDATE proposals SET enacted_epoch=null,ratified_epoch=null,dropped_epoch=null,expired_epoch=null,expiration_epoch=null`,
      );
      await source.query(`UPDATE proposals SET ${fields}`);
      const page = await feed({ at: anchor });
      expect(
        page.items.find((item) => item.kind === 'vote')?.action?.status,
      ).toBe(status);
    }
    // An unknown chain epoch never reports an open vote.
    const [{ status }] = await source.query<{ status: string }[]>(
      `SELECT jsonb_build_object(${timelineVoteReferenceSql('$1::integer')})->'action'->>'status' AS status
        FROM (SELECT 'action1' AS proposal_id,NULL AS governance_type,NULL AS title,NULL AS anchor_url,NULL AS anchor_hash,
          NULL::int AS enacted_epoch,NULL::int AS ratified_epoch,NULL::int AS dropped_epoch,NULL::int AS expired_epoch,650 AS expiration_epoch) v`,
      [null],
    );
    expect(status).toBe('unknown');
    await source.query('DELETE FROM proposals');
    const page = await feed({ limit: '100' });
    expect(page.items.find((item) => item.kind === 'vote')?.action).toEqual({
      id: 'action1',
      title: null,
      type: null,
      status: 'unknown',
    });
  });
  it('pages in both directions without gaps across same-microsecond events', async () => {
    const all = await feed();
    const collected: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await feed({ limit: '1', ...(cursor ? { cursor } : {}) });
      collected.push(...ids(page.items));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(collected).toEqual(ids(all.items));
    cursor = all.items.at(-1).cursor;
    const ascending = [ids(all.items).at(-1)];
    while (cursor) {
      const page = await feed({ limit: '1', cursor, loadDirection: 'newer' });
      ascending.push(...ids(page.items));
      cursor = page.prevCursor ?? undefined;
    }
    expect(ascending.reverse()).toEqual(ids(all.items));
    const anchored = await feed({ at: all.items[2].cursor, limit: '2' });
    expect(ids(anchored.items)).toEqual(['note:1', 'delegation:1']);
    expect(anchored.relocated).toBe(false);
  });
  it('filters only delegations inclusively before paging, with exact decimal arithmetic', async () => {
    const page = await feed({ minDelegationAda: '500' });
    expect(ids(page.items)).toEqual([
      'vote:1',
      'vote:2',
      'note:1',
      'delegation:1',
    ]);
    expect(
      ids(
        (
          await feed({
            minDelegationAda: '500',
            limit: '1',
            cursor: page.items[2].cursor,
          })
        ).items,
      ),
    ).toEqual(['delegation:1']);
    expect(ids((await feed({ minDelegationAda: '999999999' })).items)).toEqual([
      'vote:1',
      'vote:2',
      'note:1',
    ]);
  });
  it('relocates a valid withdrawn anchor to the nearest later event, or empty beyond the head', async () => {
    const all = await feed();
    const note = all.items[2];
    await source.query('DELETE FROM note WHERE id=1');
    const relocated = await feed({ at: note.cursor, limit: '1' });
    expect(relocated.relocated).toBe(true);
    expect(ids(relocated.items)).toEqual(['vote:2']);
    const beyond = encodeActivityCursor(
      { time: '999999999999999999', kind: 'vote', id: 'missing' },
      'raw:all',
    );
    expect(await feed({ at: beyond })).toMatchObject({
      items: [],
      relocated: true,
    });
  });
  it('bypasses cache at the head, counts all new events, and drains bounded batches', async () => {
    const initial = await feed();
    expect(await head(initial.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain', '2026-11-25T12:00:00Z'::timestamptz + n*interval '1 microsecond' FROM generate_series(10,12) n`,
    );
    expect((await feed()).items).toEqual(initial.items);
    const first = await head(initial.headCursor, { limit: '2' });
    expect(first.count).toBe(3);
    expect(ids(first.items)).toEqual(['vote:11', 'vote:10']);
    const second = await head(first.headCursor, { limit: '2' });
    expect(second.count).toBe(1);
    expect(ids(second.items)).toEqual(['vote:12']);
    expect(await head(second.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
  });
  it('groups by UTC day with stable anchors, and updates an existing group without a new-row count', async () => {
    const grouped = await feed({ groupSmallDelegations: 'true' });
    expect(ids(grouped.items)).toContain('delegation_group:2026-11-25');
    expect(
      grouped.items.find((i) => i.kind === 'delegation_group'),
    ).toMatchObject({ count: 1, amountAda: '499.990000' });
    const anchor = grouped.items.find(
      (i) => i.kind === 'delegation_group',
    ).cursor;
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (10,'delegation','2026-11-25T12:00:00Z',650,'drep1','stake10','{"total_stake":"1000000"}'), (11,'delegation','2026-11-26T00:00:00Z',650,'drep1','stake11','{"total_stake":"2000000"}')`,
    );
    const changed = await head(grouped.headCursor, {
      groupSmallDelegations: 'true',
      limit: '1',
    });
    expect(changed.count).toBe(1);
    expect(changed.items).toEqual([]);
    expect(changed.updatedGroups).toHaveLength(1);
    expect(changed.updatedGroups[0]).toMatchObject({
      cursor: anchor,
      count: 2,
      amountAda: '500.990000',
    });
    const next = await head(changed.headCursor, {
      groupSmallDelegations: 'true',
      limit: '1',
    });
    expect(ids(next.items)).toEqual(['delegation_group:2026-11-26']);
    const anchored = await feed({ groupSmallDelegations: 'true', at: anchor });
    expect(anchored.items[0].cursor).toBe(anchor);
    expect(decodeActivityCursor(anchor).id).toBe('2026-11-25');
  });

  it('bounds database calls and cache lifetime, isolates filters, and protects cached responses from mutation', async () => {
    const spy = vi.spyOn(source, 'query');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const first = await feed();
    first.items.length = 0;
    expect((await feed()).items).toHaveLength(6);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ids((await feed({ loadDirection: 'newer' })).items)).toEqual([
      'vote:1',
      'vote:2',
      'note:1',
      'delegation:1',
      'delegation:2',
      'delegation:3',
    ]);
    await feed({ minDelegationAda: '500' });
    expect(spy).toHaveBeenCalledTimes(2);
    await head(first.headCursor);
    expect(spy).toHaveBeenCalledTimes(3);
    clock.mockReturnValue(16000);
    await feed();
    expect(spy).toHaveBeenCalledTimes(4);
    clock.mockReturnValue(32000);
    const burst = await Promise.all([feed(), feed(), feed()]);
    expect(spy).toHaveBeenCalledTimes(5);
    burst[0].items.length = 0;
    expect(burst[1].items).toHaveLength(6);
  });
  it('creates idempotent concurrent partial head-query indexes and reverses them', async () => {
    const run = async (file: string) => {
      const sql = readFileSync(resolve('scripts', file), 'utf8');
      const commands = sql
        .split(';')
        .map((command) => command.trim())
        .filter(Boolean);
      for (const command of commands) await source.query(command);
    };
    await run('activity-indexes.sql');
    await run('activity-indexes.sql');
    const indexes: unknown = await source.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname LIKE 'pg_temp_%' AND indexname LIKE 'idx_activity_%'`,
    );
    expect(indexes).toHaveLength(3);
    await run('activity-indexes-down.sql');
    expect(
      await source.query(
        `SELECT indexname FROM pg_indexes WHERE schemaname LIKE 'pg_temp_%' AND indexname LIKE 'idx_activity_%'`,
      ),
    ).toEqual([]);
  });
  it('keeps head polling off historical vote rows with the rollout index', async () => {
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain','2020-01-01T00:00:00Z'::timestamptz+n*interval '1 microsecond' FROM generate_series(1000,20999) n`,
    );
    await source.query(
      `CREATE INDEX idx_activity_head_test ON proposal_votes (block_time DESC,id DESC) WHERE voter_role='drep' AND block_time IS NOT NULL`,
    );
    await source.query('ANALYZE proposal_votes');
    const initial = await feed();
    const spy = vi.spyOn(source, 'query');
    expect(await head(initial.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
    expect(feedCalls(spy)).toHaveLength(1);
    const [[sql, parameters]] = feedCalls(spy);
    interface PlanNode {
      'Relation Name'?: string;
      'Node Type': string;
      'Actual Rows': number;
      'Rows Removed by Filter'?: number;
      Plans?: PlanNode[];
    }
    const plan = await source.query<{ 'QUERY PLAN': { Plan: PlanNode }[] }[]>(
      `EXPLAIN (ANALYZE,FORMAT JSON) ${sql}`,
      parameters,
    );
    const scans: PlanNode[] = [];
    const walk = (node: PlanNode) => {
      if (node['Relation Name'] === 'proposal_votes') scans.push(node);
      for (const child of node.Plans ?? []) walk(child);
    };
    walk(plan[0]['QUERY PLAN'][0].Plan);
    expect(scans.length).toBeGreaterThan(0);
    expect(
      scans.every(
        (scan) =>
          scan['Node Type'].includes('Index') &&
          scan['Actual Rows'] + (scan['Rows Removed by Filter'] ?? 0) <= 1,
      ),
    ).toBe(true);
  });
  it('pages every cursor exactly like the full feed in each view and direction', async () => {
    await source.query(`
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep'||(n%2+1),'drep','yes','2026-11-22T10:00:00Z'::timestamptz+(n/3)*interval '7 hours' FROM generate_series(20,31) n;
      INSERT INTO note SELECT n,1,'N'||n,'secret body','everyone','2026-11-22T10:00:00Z'::timestamptz+(n/2)*interval '9 hours',now(),null FROM generate_series(20,25) n;
      INSERT INTO drep_timeline_event SELECT n,'delegation','2026-11-22T10:00:00Z'::timestamptz+(n/3)*interval '5 hours',650,'drep'||(n%2+1),'stake'||n,
        CASE WHEN n%7=0 THEN '{}'::jsonb ELSE jsonb_build_object('total_stake',((n%4)*300000000)::text) END FROM generate_series(20,45) n;
    `);
    await source.query(
      `UPDATE proposal_votes SET anchor_url='ipfs://rationale',anchor_hash='hash' WHERE id%2=0; UPDATE proposals SET expiration_epoch=650`,
    );
    for (const view of [
      {},
      { minDelegationAda: '300' },
      { groupSmallDelegations: 'true' },
      { groupSmallDelegations: 'true', minDelegationAda: '1' },
    ]) {
      const all = (await feed({ ...view, limit: '100' })).items;
      expect(all.length).toBeGreaterThan(20);
      expect(
        all.find((item) => item.kind === 'vote' && Number(item.id) % 2 === 0)
          ?.rationale,
      ).toEqual({ url: 'ipfs://rationale', hash: 'hash' });
      expect(all.find((item) => item.kind === 'note')).toHaveProperty(
        'preview',
      );
      const walked: typeof all = [];
      let page = await feed({ ...view, limit: '3' });
      expect(page.prevCursor).toBeNull();
      for (let step = 0; step <= all.length; step++) {
        walked.push(...page.items);
        if (page.nextCursor === null) break;
        page = await feed({ ...view, limit: '3', cursor: page.nextCursor });
      }
      expect(page.nextCursor).toBeNull();
      expect(walked).toEqual(all);
      const reverse = [...page.items];
      for (
        let step = 0;
        page.prevCursor !== null && step <= all.length;
        step++
      ) {
        page = await feed({
          ...view,
          limit: '3',
          cursor: page.prevCursor,
          loadDirection: 'newer',
        });
        reverse.unshift(...page.items);
      }
      expect(page.prevCursor).toBeNull();
      expect(reverse).toEqual(all);
      expect(new Set(walked.map((item) => item.cursor)).size).toBe(all.length);
      const at = (i: number) => all.slice(i, i + 3).map((item) => item.cursor);
      for (let i = 0; i < all.length; i++) {
        const cursor = all[i].cursor;
        const older = await feed({ ...view, limit: '3', cursor });
        expect(older.items.map((item) => item.cursor)).toEqual(at(i + 1));
        expect(older.nextCursor !== null).toBe(i + 4 < all.length);
        expect(older.prevCursor !== null).toBe(older.items.length > 0);
        const newer = await feed({
          ...view,
          limit: '3',
          cursor,
          loadDirection: 'newer',
        });
        expect(newer.items.map((item) => item.cursor)).toEqual(
          all.slice(Math.max(0, i - 3), i).map((item) => item.cursor),
        );
        expect(newer.prevCursor !== null).toBe(i > 3);
        expect(newer.nextCursor !== null).toBe(i > 0);
        const anchored = await feed({ ...view, limit: '3', at: cursor });
        expect(anchored.items).toEqual(all.slice(i, i + 3));
        if (i >= 3 && i + 6 <= all.length) {
          const above = await feed({
            ...view,
            limit: '3',
            cursor: anchored.prevCursor,
            loadDirection: 'newer',
          });
          const below = await feed({
            ...view,
            limit: '3',
            cursor: anchored.nextCursor,
          });
          expect([...above.items, ...anchored.items, ...below.items]).toEqual(
            all.slice(i - 3, i + 6),
          );
        }
        expect(anchored.headCursor).toBe(
          (await feed({ ...view, limit: '3' })).headCursor,
        );
      }
    }
  }, 60_000);
  it('keeps cursor pages off historical rows with the rollout indexes', async () => {
    await source.query(`
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain','2020-01-01T00:00:00Z'::timestamptz+n*interval '1 second' FROM generate_series(1000,20999) n;
      INSERT INTO drep_timeline_event SELECT n,'delegation','2020-01-01T00:00:00Z'::timestamptz+n*interval '10 minutes',650,'drep1','stake'||n,jsonb_build_object('total_stake',(n%3*400000000)::text) FROM generate_series(1000,20999) n;
      CREATE INDEX idx_activity_votes_test ON proposal_votes (block_time DESC,id DESC) WHERE voter_role='drep' AND block_time IS NOT NULL;
      CREATE INDEX idx_activity_delegations_test ON drep_timeline_event (timestamp DESC,id DESC) WHERE event_type='delegation' AND drep_id IS NOT NULL;
      ANALYZE proposal_votes; ANALYZE drep_timeline_event;
    `);
    interface PlanNode {
      'Relation Name'?: string;
      'Node Type': string;
      'Actual Rows': number;
      'Actual Loops': number;
      'Rows Removed by Filter'?: number;
      Plans?: PlanNode[];
    }
    for (const view of [{}, { groupSmallDelegations: 'true' }]) {
      const page = await feed({ ...view, limit: '100' });
      const middle = page.items[50].cursor;
      for (const limit of ['7', '100'])
        for (const input of [
          {},
          { cursor: middle },
          { cursor: middle, loadDirection: 'newer' },
          { at: middle },
        ]) {
          service = makeService();
          const spy = vi.spyOn(source, 'query');
          await feed({ ...view, ...input, limit });
          const [[sql, parameters]] = feedCalls(spy);
          spy.mockRestore();
          const plan = await source.query<
            { 'QUERY PLAN': { Plan: PlanNode }[] }[]
          >(`EXPLAIN (ANALYZE,FORMAT JSON) ${sql}`, parameters);
          if (process.env.ACTIVITY_PLAN_OUTPUT_DIR) {
            mkdirSync(process.env.ACTIVITY_PLAN_OUTPUT_DIR, {
              recursive: true,
            });
            const mode = 'groupSmallDelegations' in view ? 'grouped' : 'raw';
            let direction = 'first';
            if ('cursor' in input) direction = input.loadDirection ?? 'older';
            if ('at' in input) direction = 'at';
            writeFileSync(
              resolve(
                process.env.ACTIVITY_PLAN_OUTPUT_DIR,
                `limit-${limit}-${mode}-${direction}.json`,
              ),
              JSON.stringify(plan, null, 2),
            );
          }
          let touched = 0;
          const walk = (node: PlanNode) => {
            if (
              node['Relation Name'] === 'proposal_votes' ||
              node['Relation Name'] === 'drep_timeline_event'
            ) {
              expect(node['Node Type']).toMatch(/Index|Bitmap Heap/);
              touched +=
                (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) *
                node['Actual Loops'];
            }
            for (const child of node.Plans ?? []) walk(child);
          };
          walk(plan[0]['QUERY PLAN'][0].Plan);
          // The original seven-row budget scales with limit; grouped pages read whole UTC days.
          expect(touched).toBeGreaterThan(0);
          expect(touched).toBeLessThan((4000 * Number(limit)) / 7);
        }
    }
  });
  it('validates and clamps over HTTP and rejects cursors from another view', async () => {
    const http = () => request(app.getHttpServer() as Server);
    await http().get('/misc/activity?limit=7&cursor=').expect(200);
    const response = await http().get('/misc/activity?limit=999').expect(200);
    expect((response.body as ActivityPage).items).toHaveLength(6);
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain', '2026-11-25T12:00:00Z'::timestamptz + n*interval '1 microsecond' FROM generate_series(10,129) n`,
    );
    const capped = await http()
      .get('/misc/activity?limit=999&minDelegationAda=0')
      .expect(200);
    expect((capped.body as ActivityPage).items).toHaveLength(100);
    await http().get('/misc/activity?cursor=bad').expect(400);
    await http().get('/misc/activity/head').expect(400);
    const all = await feed();
    await http()
      .get('/misc/activity')
      .query({ cursor: all.items[0].cursor, minDelegationAda: '500' })
      .expect(400);
    await http()
      .get('/misc/activity/head')
      .query({ cursor: all.headCursor })
      .expect('Cache-Control', 'no-store')
      .expect(200);
  });
});
