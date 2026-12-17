import { runtimeFixture } from '../src/runtime-config/runtime-config.fixture';
import 'reflect-metadata';
import type { MockInstance } from 'vitest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import request from 'supertest';
import {
  fakeActivity,
  seededDelegations,
  seededDrepVotes,
  seededGateway,
} from './gateway-actions.fake';
import { ActivityService } from '../src/activity/activity.service';
import { ActivityController } from '../src/activity/activity.controller';
import {
  activityFiguresSchema,
  activityPageSchema,
  activityQuerySchema,
  activityScope,
} from '../src/activity/activity.schemas';
import { encodeActivityCursor } from '../src/activity/activity.cursor';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { ACTIVITY_CACHE_MS } from '../src/activity/activity.types';
import { MAINNET_CALENDAR } from '../src/common/epoch-calendar';
import { createValidationTestApp } from './helpers/validation-test-app';

const start = Date.parse('2026-11-25T00:00:00Z');
const [, ACTIVITY_EPOCH_DURATION_MS] = MAINNET_CALENDAR;
const anchor = start - 650 * ACTIVITY_EPOCH_DURATION_MS;

describe('Pulse epoch figures over PostgreSQL and HTTP', () => {
  let db: DataSource;
  let service: ActivityService;
  let app: INestApplication;
  let now: MockInstance<() => number>;
  const http = () => request(app.getHttpServer() as Server);
  const expected = {
    epoch: 650,
    sourceUpdatedAt: '2026-11-25T12:00:00.000Z',
    // Every vote cast in the epoch, as the gateway counts them: drep1's replaced vote included.
    votes: { total: 13, yes: null, no: null, abstain: null },
    // The gateway counts delegations; their DReps and stake are not served yet.
    delegations: { count: 20, dreps: null, lovelace: null },
    notes: { count: 4, dreps: 4 },
  };
  beforeAll(async () => {
    if (!process.env.ACTIVITY_TEST_DATABASE_URL)
      throw new Error(
        'Set ACTIVITY_TEST_DATABASE_URL to an isolated PostgreSQL database',
      );
    db = await new DataSource({
      type: 'postgres',
      url: process.env.ACTIVITY_TEST_DATABASE_URL,
      extra: { max: 1 },
    }).initialize();
    await db.query(`
      CREATE TEMP TABLE sync_state (key text, updated_at timestamptz, last_processed_id bigint);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY, hex text, metadata jsonb);
      CREATE TEMP TABLE proposals (id text PRIMARY KEY,tx_hash text,governance_type text,expiration_epoch int,ratified_epoch int,enacted_epoch int,dropped_epoch int,expired_epoch int);
      CREATE TEMP TABLE proposal_metadata (proposal_id text,hash text,json_metadata jsonb);
      CREATE TEMP TABLE proposal_votes (id bigint,proposal_id text,voter text,voter_role text,vote text,block_time timestamptz,anchor_url text,anchor_hash text);
      CREATE TEMP TABLE signature (id int,"drepId" int,"voterId" text,drep_bech32 text);
      CREATE TEMP TABLE note (id int,"drepId" int,title text,content text,visibility text,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE drep_timeline_event (id bigint,event_type text,timestamp timestamptz,epoch int,drep_id text,stake_address text,metadata jsonb);
      CREATE INDEX figures_votes_time ON proposal_votes(block_time) WHERE voter_role='drep' AND block_time IS NOT NULL;
      CREATE INDEX figures_notes_time ON note("createdAt") WHERE visibility='everyone' AND "deletedAt" IS NULL;
      CREATE INDEX figures_delegations_time ON drep_timeline_event(timestamp) WHERE event_type='delegation' AND drep_id IS NOT NULL;
      CREATE INDEX figures_delegations_epoch ON drep_timeline_event(epoch,timestamp) WHERE event_type='delegation' AND drep_id IS NOT NULL;
    `);
  });
  beforeEach(async () => {
    now = vi.spyOn(Date, 'now').mockReturnValue(start + 86400000);
    await db.query(`TRUNCATE proposal_votes,note,signature,drep_timeline_event;
      INSERT INTO proposal_votes(id,proposal_id,voter,voter_role,vote,block_time)
        SELECT n,'action1','drep'||n,'drep',CASE WHEN n<=8 THEN 'yes' WHEN n<=10 THEN 'no' ELSE 'abstain' END,'2026-11-25T10:00:00Z' FROM generate_series(1,12) n;
      INSERT INTO proposal_votes VALUES
        (13,'action1','drep1','drep','no','2026-11-25T09:00:00Z',null,null),
        (14,'action1','pool1','spo','yes','2026-11-25T13:00:00Z',null,null),
        (15,'action1','old','drep','yes','2026-11-24T23:59:59Z',null,null);
      INSERT INTO drep_timeline_event
        SELECT n,'delegation','2026-11-25T11:00:00Z',CASE WHEN n=20 THEN null ELSE 650 END,'drep'||(1+n%2),'stake'||n,
          jsonb_build_object('total_stake',CASE WHEN n=20 THEN '9007199254740993' WHEN n<=14 THEN '1' ELSE '1400000001' END) FROM generate_series(1,20) n;
      INSERT INTO drep_timeline_event VALUES (21,'undelegation','2026-11-25T13:00:00Z',650,'drep1','stake1','{"total_stake":"999"}'),(22,'delegation','2026-11-25T13:00:00Z',650,null,'stake1','{"total_stake":"999"}');
      INSERT INTO signature SELECT n,n,'drep'||n,null FROM generate_series(1,4) n;
      INSERT INTO signature VALUES (5,1,'drep1',null),(6,5,null,'drep1');
      INSERT INTO note SELECT n,n,'Note','text','everyone','2026-11-25T12:00:00Z',now(),null FROM generate_series(1,4) n;
      INSERT INTO note VALUES
        (5,1,'Private','secret','myself','2026-11-25T13:00:00Z',now(),null),
        (6,1,'Draft','secret','draft','2026-11-25T13:00:00Z',now(),null),
        (7,1,'Deleted','secret','everyone','2026-11-25T13:00:00Z',now(),now()),
        (8,99,'No identity','secret','everyone','2026-11-25T13:00:00Z',now(),null);
    `);
    service = new ActivityService(
      runtimeFixture(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          CARDANO_EPOCH_ANCHOR_MS: String(anchor),
        }),
      ),
      db,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: String(anchor),
      }),
      {
        getLatestBlock: vi.fn().mockResolvedValue({ epoch: 650 }),
      } as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(db, anchor), seededDelegations(db, anchor)),
      seededGateway(db),
    );
    app = await createValidationTestApp(ActivityController, [
      { provide: ActivityService, useValue: service },
    ]);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app?.close();
  });
  afterAll(async () => {
    await db?.destroy();
  });

  it('counts every vote cast, every delegation and only public notes', async () => {
    const response = await http()
      .get('/misc/activity/figures')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(activityFiguresSchema.parse(response.body)).toEqual(expected);
  });
  it('counts each vote cast, on any action, and distinct note identities', async () => {
    await db.query(
      `INSERT INTO proposal_votes VALUES (16,'action2','drep1','drep','no','2026-11-25T10:00:00Z',null,null),(17,'action1','drep1','drep','abstain','2026-11-25T10:00:00Z',null,null); INSERT INTO note VALUES (9,5,'Another','text','everyone','2026-11-25T12:00:00Z',now(),null)`,
    );
    expect(await service.getFigures()).toMatchObject({
      votes: { total: 15, yes: null, no: null, abstain: null },
      notes: { count: 5, dreps: 4 },
    });
  });
  it.each([
    {
      category: 'n',
      drep: 'absent',
      minDelegationAda: '99999999',
      groupSmallDelegations: 'true',
    },
    {
      category: 'va',
      type: 'info_action',
      action: 'absent',
      drep: 'absent',
      groupSmallDelegations: 'false',
    },
  ])(
    'returns identical figures from head with filters %j without another figures read',
    async (filters) => {
      const spy = vi.spyOn(db, 'query');
      const figures = (await http().get('/misc/activity/figures').expect(200))
        .body as unknown;
      const query = activityQuerySchema.parse(filters);
      const cursor = encodeActivityCursor(
        { time: String(start * 1000), kind: 'vote', id: '1' },
        `head:${activityScope(query)}`,
      );
      const response = await http()
        .get('/misc/activity/head')
        .query({ ...filters, cursor })
        .expect(200);
      const page = activityPageSchema.parse(response.body);
      expect(page.figures).toEqual(figures);
      expect(page.items).toEqual([]);
      expect(
        spy.mock.calls.filter(
          ([sql]) =>
            typeof sql === 'string' && sql.startsWith('/* activity figures */'),
        ),
      ).toHaveLength(1);
      // The standalone endpoint ignores filters rather than silently returning a scoped card.
      expect(
        (
          await http()
            .get('/misc/activity/figures?category=va&drep=absent')
            .expect(200)
        ).body,
      ).toEqual(figures);
    },
  );
  it('keeps the first page available when only figures are unavailable', async () => {
    vi.spyOn(service, 'getFigures').mockRejectedValueOnce(
      new Error('figures unavailable'),
    );
    const response = await http().get('/misc/activity').expect(200);
    expect(
      activityPageSchema.parse(response.body).items.length,
    ).toBeGreaterThan(0);
    expect(await service.getFigures()).toEqual(expected);
  });
  it('counts every delegation entry from the gateway without inventing stake', async () => {
    await db.query(
      `INSERT INTO drep_timeline_event VALUES (23,'delegation','2026-11-25T11:00:00Z',650,'drep1','stake1','{}'),(24,'delegation','2026-11-25T11:00:00Z',650,'drep1','stake2','{"total_stake":"bad"}')`,
    );
    expect(await service.getFigures()).toMatchObject({
      delegations: { count: 22, dreps: null, lovelace: null },
    });
  });
  it('coalesces reads, protects cached data, and expires with the first page', async () => {
    const spy = vi.spyOn(db, 'query');
    const pages = await Promise.all([
      service.getActivity(activityQuerySchema.parse({})),
      service.getFigures(),
      service.getFigures(),
    ]);
    expect(pages[1]).toEqual(expected);
    const figures = pages[1];
    figures.votes.total = 0;
    expect(await service.getFigures()).toEqual(expected);
    await db.query(
      `INSERT INTO proposal_votes VALUES (16,'action2','drep1','drep','yes','2026-11-25T14:00:00Z',null,null)`,
    );
    now.mockReturnValue(start + 86400000 + ACTIVITY_CACHE_MS - 1);
    expect(await service.getFigures()).toEqual(expected);
    expect(
      (await service.getActivity(activityQuerySchema.parse({}))).items,
    ).toEqual(pages[0].items);
    now.mockReturnValue(start + 86400000 + ACTIVITY_CACHE_MS);
    expect(await service.getFigures()).toMatchObject({
      votes: { total: 14 },
      sourceUpdatedAt: '2026-11-25T14:00:00.000Z',
    });
    expect(
      (await service.getActivity(activityQuerySchema.parse({}))).items[0].id,
    ).toBe(`${'16'.padStart(64, '0')}:0`);
    expect(
      spy.mock.calls.filter(
        ([sql]) =>
          typeof sql === 'string' && sql.startsWith('/* activity figures */'),
      ),
    ).toHaveLength(2);
  });
  it('keeps the recorded source time when indexing is behind and rolls over before the cache expires', async () => {
    now.mockReturnValue(start + ACTIVITY_EPOCH_DURATION_MS - 1);
    expect(await service.getFigures()).toEqual(expected);
    now.mockReturnValue(start + ACTIVITY_EPOCH_DURATION_MS);
    expect(await service.getFigures()).toEqual({
      epoch: 651,
      sourceUpdatedAt: null,
      votes: { total: 0, yes: null, no: null, abstain: null },
      delegations: { count: 0, dreps: null, lovelace: null },
      notes: { count: 0, dreps: 0 },
    });
    const cursor = encodeActivityCursor(
      { time: String(start * 1000), kind: 'vote', id: '1' },
      `head:${activityScope(activityQuerySchema.parse({}))}`,
    );
    expect(
      (await service.getActivity(activityQuerySchema.parse({ cursor }), true))
        .figures,
    ).toMatchObject({
      epoch: 651,
      votes: { total: 0 },
      notes: { count: 0 },
      delegations: { count: 0 },
    });
    await db.query(
      `INSERT INTO note VALUES (9,1,'New epoch','text','everyone','2026-11-30T00:00:00Z',now(),null)`,
    );
    now.mockReturnValue(start + ACTIVITY_EPOCH_DURATION_MS + ACTIVITY_CACHE_MS);
    expect(await service.getFigures()).toMatchObject({
      epoch: 651,
      notes: { count: 1, dreps: 1 },
      sourceUpdatedAt: '2026-11-30T00:00:00.000Z',
    });
  });
  it('preserves the last same-epoch figures on a transient database failure, never invents zeros', async () => {
    expect(await service.getFigures()).toEqual(expected);
    now.mockReturnValue(start + 86400000 + ACTIVITY_CACHE_MS);
    const query = vi
      .spyOn(db, 'query')
      .mockRejectedValue(new Error('database unavailable'));
    expect(await service.getFigures()).toEqual(expected);
    now.mockReturnValue(start + ACTIVITY_EPOCH_DURATION_MS);
    await expect(service.getFigures()).rejects.toThrow('database unavailable');
    query.mockRestore();
  });
  it('does not visit history while aggregating the bounded current epoch', async () => {
    await db.query(`INSERT INTO proposal_votes(id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'old','drep'||n,'drep','yes','2020-01-01' FROM generate_series(1000,20999) n;
      INSERT INTO note SELECT n,1,'Old','text','everyone','2020-01-01',now(),null FROM generate_series(1000,20999) n;
      INSERT INTO drep_timeline_event SELECT n,'delegation','2020-01-01',200,'drep1','old','{"total_stake":"1"}' FROM generate_series(1000,20999) n;
      ANALYZE proposal_votes; ANALYZE note; ANALYZE drep_timeline_event;`);
    const spy = vi.spyOn(db, 'query');
    expect(await service.getFigures()).toEqual(expected);
    const call = spy.mock.calls.find(
      ([sql]) =>
        typeof sql === 'string' && sql.startsWith('/* activity figures */'),
    );
    expect(call).toBeDefined();
    if (!call) throw new Error('Missing figures query');
    const plans = await db.query<{ 'QUERY PLAN': { Plan: Plan }[] }[]>(
      `EXPLAIN (ANALYZE,FORMAT JSON) ${call[0]}`,
      call[1],
    );
    type Plan = {
      'Relation Name'?: string;
      'Node Type': string;
      'Actual Rows': number;
      'Actual Loops': number;
      'Rows Removed by Filter'?: number;
      Plans?: Plan[];
    };
    let visits = 0;
    const walk = (plan: Plan) => {
      if (
        ['proposal_votes', 'note', 'drep_timeline_event'].includes(
          plan['Relation Name'] ?? '',
        )
      ) {
        expect(plan['Node Type']).toMatch(/Index|Bitmap Heap/);
        visits +=
          (plan['Actual Rows'] + (plan['Rows Removed by Filter'] ?? 0)) *
          plan['Actual Loops'];
      }
      plan.Plans?.forEach(walk);
    };
    walk(plans[0]['QUERY PLAN'][0].Plan);
    expect(visits).toBeGreaterThan(0);
    expect(visits).toBeLessThan(100);
  });
});
