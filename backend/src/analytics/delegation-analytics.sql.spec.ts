import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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
import { DataSource, type QueryRunner } from 'typeorm';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ConfigService } from '@nestjs/config';
import { AddDelegationAnalytics1796326000000 } from '../migrations/1796326000000-AddDelegationAnalytics';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import {
  DELEGATION_EVENTS_SQL,
  STAKED_HISTORY_SQL,
} from './delegation-analytics.sql';
import { DELEGATION_SIZE_BANDS } from './delegation-analytics.types';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import type {
  DelegationAnalytics,
  StakedDelegationPoint,
  DelegationChangePoint,
  DelegationAmount,
} from './delegation-analytics.types';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('delegation analytics PostgreSQL / HTTP', () => {
  const schema = 'delegation_' + randomUUID().replaceAll('-', '');
  let db: DataSource,
    r: QueryRunner,
    app: INestApplication,
    service: DelegationAnalyticsService;
  const migration = new AddDelegationAnalytics1796326000000();
  const delegators = {
    source: 'DRep delegator reconciliation',
    status: 'complete',
    onRecordFromEpoch: 99,
    latestEpoch: 100,
    updatedAt: '2026-12-01T00:00:00Z',
    points: [
      { epoch: 99, count: 7 },
      { epoch: 100, count: 8 },
    ],
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    r = db.createQueryRunner();
    await r.connect();
    await r.query(`CREATE SCHEMA ${schema};SET search_path TO ${schema}`);
    await migration.up(r);
    await r.query(`CREATE TABLE drep_timeline_event(id bigserial PRIMARY KEY,epoch int,event_type text,stake_address text,drep_id text,previous_drep text,metadata jsonb,slot bigint,tx_index int,tx_hash text,created_at timestamptz DEFAULT now());
      INSERT INTO delegation_stake_epochs VALUES
      ('preview',97,100,200,300,600,repeat('a',64),'2026-12-01Z'),
      ('preview',98,0,110,550,660,repeat('b',64),'2026-12-02Z'),
      ('mainnet',99,1,1,1,3,repeat('c',64),'2026-12-03Z');
      INSERT INTO drep_timeline_event(epoch,event_type,stake_address,drep_id,previous_drep,metadata,slot,tx_index,tx_hash) VALUES
      (98,'delegation','a','A',NULL,'{"first_delegation":true,"total_stake":"100"}',1,0,'t1'),
      (99,'delegation','a','B',NULL,'{"total_stake":"200"}',2,0,'t2'),
      (99,'undelegation','a','A','A','{"target_drep":"B","total_stake":"200"}',2,100,'t2'),
      (99,'delegation','a','B',NULL,'{"total_stake":"200"}',3,0,'t3'),
      (99,'undelegation','fake','C',NULL,'{}',4,0,'synthetic-undelegation-C'),
      (100,'undelegation','a','B',NULL,'{"total_stake":"300"}',5,0,'t5');
      INSERT INTO delegation_size_epochs SELECT 99,'2026-12-01Z',jsonb_agg(jsonb_build_object('id',id,'addresses',1,'lovelace',lower_lovelace::text) ORDER BY ordinal) FROM delegation_size_bands;`);
    let tail: Promise<unknown> = Promise.resolve();
    const source = {
      query: (sql: string, params?: unknown[]) => {
        const next = tail.then(() => r.query(sql, params));
        tail = next.catch(() => undefined);
        return next;
      },
      transaction: (work: (manager: DataSource) => Promise<unknown>) =>
        work(source),
    } as unknown as DataSource;
    service = new DelegationAnalyticsService(
      source,
      {
        readGatewayGovernance: () =>
          Promise.resolve({
            source: 'dbsync',
            epoch: 100,
            block_height: 1,
            slot: 1,
            updated_at: '2026-12-01T00:00:00Z',
            data: { network: 'preview' },
            next_cursor: null,
          }),
      } as unknown as BlockfrostService,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {
        getDReps: () => Promise.resolve({ delegatingAddresses: delegators }),
      } as unknown as DRepAnalyticsService,
    );
    const module = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: DelegationAnalyticsService, useValue: service },
        { provide: AnalyticsService, useValue: {} },
        { provide: DRepAnalyticsService, useValue: {} },
        { provide: GovernanceActionAnalyticsService, useValue: {} },
        { provide: VotingBodiesAnalyticsService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetProfileMetricsCache();
  });
  afterAll(async () => {
    await app?.close();
    if (r) {
      await r.query(`DROP SCHEMA ${schema} CASCADE`);
      await r.release();
    }
    await db?.destroy();
  });
  it('reads the stored staked-ada split of this network only, with exact lovelace and the sum intact', async () => {
    const [held] = (await r.query(STAKED_HISTORY_SQL, [
      'preview',
      97,
      100,
    ])) as {
      first_epoch: number;
      latest_epoch: number;
      updated_at: Date;
      points: StakedDelegationPoint[];
    }[];
    expect(held).toMatchObject({ first_epoch: 97, latest_epoch: 98 });
    expect(held.updated_at.toISOString()).toBe('2026-12-02T00:00:00.000Z');
    expect(held.points).toEqual([
      {
        epoch: 97,
        delegatedToDReps: '100',
        automaticOptions: '200',
        noGovernanceDelegation: '300',
        total: '600',
      },
      {
        epoch: 98,
        delegatedToDReps: '0',
        automaticOptions: '110',
        noGovernanceDelegation: '550',
        total: '660',
      },
    ]);
    await expect(
      r.query(
        `INSERT INTO delegation_stake_epochs VALUES ('preview',99,1,1,1,4,repeat('d',64),now())`,
      ),
    ).rejects.toThrow();
  });
  it('classifies ordered certificates without counting a synthetic departure or same-target renewal', async () => {
    const [read] = (await r.query(DELEGATION_EVENTS_SQL, [99, 100, 100])) as {
      points: DelegationChangePoint[];
      changed: DelegationAmount;
      first_epoch: number;
      latest_epoch: number;
    }[];
    expect(read.first_epoch).toBe(98);
    const result = read;
    expect(result.points[0]).toEqual({
      epoch: 99,
      first: { addresses: 0, lovelace: '0' },
      changed: { addresses: 1, lovelace: '200' },
      removed: { addresses: 0, lovelace: '0' },
    });
    expect(result.points[1].removed).toEqual({ addresses: 1, lovelace: '300' });
  });
  it('serves one validated endpoint, independent coverage and the exact reused delegator series', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get('/analytics/delegation?from=97&to=100')
      .expect(200);
    const result = response.body as DelegationAnalytics;
    expect(result.delegators).toEqual(delegators);
    expect(result.stakedAda).toMatchObject({
      status: 'partial',
      reason: 'latest_epoch_not_settled',
      onRecordFromEpoch: 97,
      latestEpoch: 98,
    });
    expect(result.stakedAda.points.map((p) => p.epoch)).toEqual([97, 98]);
    expect(result.sizes.onRecordFromEpoch).toBe(99);
    expect(result.latestSize).toBeNull();
    expect(result.sizes.points[0].bands.map((b) => b.addresses)).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect(result.changedInPeriod).toEqual({ addresses: 1, lovelace: '200' });
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    for (const query of [
      'from=-1',
      'from=98&to=97',
      'from=bad',
      'from=1&from=2',
      'from=2147483648',
    ])
      await request(app.getHttpServer() as Server)
        .get('/analytics/delegation?' + query)
        .expect(400);
    const future = await request(app.getHttpServer() as Server)
      .get('/analytics/delegation?from=99&to=999')
      .expect(200);
    expect(future.body.period).toEqual({ from: 99, to: 100 });
  });
  it('counts an address once per epoch and period, using its latest change amount', async () => {
    await r.query('BEGIN');
    try {
      await r.query(`INSERT INTO drep_timeline_event(epoch,event_type,stake_address,drep_id,previous_drep,metadata,slot,tx_index,tx_hash) VALUES
        (99,'delegation','a','C','B','{"total_stake":"250"}',4,0,'t4'),
        (100,'delegation','a','D','C','{"total_stake":"400"}',6,0,'t6');`);
      const [read] = (await r.query(DELEGATION_EVENTS_SQL, [99, 100, 100])) as {
        points: DelegationChangePoint[];
        changed: DelegationAmount;
      }[];
      expect(read.points[0].changed).toEqual({ addresses: 1, lovelace: '250' });
      expect(read.points[1].changed).toEqual({ addresses: 1, lovelace: '400' });
      expect(read.changed).toEqual({ addresses: 1, lovelace: '400' });
    } finally {
      await r.query('ROLLBACK');
    }
  });
  it('finds the prior target before the period and through metadata-only addresses, skipping transfer departures', async () => {
    await r.query('BEGIN');
    try {
      await r.query(`INSERT INTO drep_timeline_event(epoch,event_type,stake_address,drep_id,previous_drep,metadata,slot,tx_index,tx_hash) VALUES
        (90,'delegation',NULL,'P',NULL,'{"stake_address":"m","total_stake":"10"}',0,1,'p1'),
        (99,'undelegation',NULL,'P',NULL,'{"stake_address":"m","target_drep":"Q"}',2,1,'p2'),
        (100,'delegation','m','Q',NULL,'{"total_stake":"20"}',6,0,'p3'),
        (90,'delegation','n','R',NULL,'{"total_stake":"5"}',0,2,'n1'),
        (100,'delegation','n','R',NULL,'{"total_stake":"6"}',6,1,'n2');`);
      const [read] = (await r.query(
        DELEGATION_EVENTS_SQL,
        [100, 100, 100],
      )) as {
        points: DelegationChangePoint[];
      }[];
      expect(read.points).toEqual([
        {
          epoch: 100,
          first: { addresses: 0, lovelace: '0' },
          changed: { addresses: 1, lovelace: '20' },
          removed: { addresses: 1, lovelace: '300' },
        },
      ]);
    } finally {
      await r.query('ROLLBACK');
    }
  });
  it('retains unknown targets and missing event amounts instead of guessing zero', async () => {
    await r.query('BEGIN');
    try {
      await r.query(`INSERT INTO drep_timeline_event(epoch,event_type,stake_address,drep_id,previous_drep,metadata,slot,tx_index,tx_hash) VALUES
        (100,'delegation','unknown','C',NULL,'{}',6,0,'unknown');`);
      let [read] = (await r.query(DELEGATION_EVENTS_SQL, [100, 100, 100])) as {
        points: DelegationChangePoint[];
        changed: DelegationAmount;
      }[];
      expect(read.points[0].first).toEqual({ addresses: null, lovelace: null });
      expect(read.points[0].changed).toEqual({
        addresses: null,
        lovelace: null,
      });
      expect(read.changed).toEqual({ addresses: null, lovelace: null });
      await r.query("DELETE FROM drep_timeline_event WHERE tx_hash='unknown'");
      await r.query(`INSERT INTO drep_timeline_event(epoch,event_type,stake_address,drep_id,previous_drep,metadata,slot,tx_index,tx_hash) VALUES
        (100,'delegation','known','C',NULL,'{"first_delegation":true}',6,0,'known');`);
      [read] = (await r.query(DELEGATION_EVENTS_SQL, [100, 100, 100])) as {
        points: DelegationChangePoint[];
        changed: DelegationAmount;
      }[];
      expect(read.points[0].first).toEqual({ addresses: 1, lovelace: null });
    } finally {
      await r.query('ROLLBACK');
    }
  });
  it('migration rolls down and up and the one edge constant seeds every band', async () => {
    await migration.down(r);
    await migration.up(r);
    const rows = (await r.query(
      'SELECT lower_lovelace::text,upper_lovelace::text FROM delegation_size_bands ORDER BY ordinal',
    )) as { lower_lovelace: string; upper_lovelace: string | null }[];
    expect(rows.map((row) => row.lower_lovelace)).toEqual([
      '0',
      '500000000',
      '10000000000',
      '100000000000',
      '1000000000000',
    ]);
    expect(rows.at(-1).upper_lovelace).toBeNull();
    expect(rows).toEqual(
      DELEGATION_SIZE_BANDS.map((band) => ({
        lower_lovelace: band.lowerLovelace,
        upper_lovelace: band.upperLovelace,
      })),
    );
  });
});
