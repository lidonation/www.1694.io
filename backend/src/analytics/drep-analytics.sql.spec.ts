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
import { Logger } from '@nestjs/common';
import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, type QueryRunner } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { IpfsService } from 'src/ipfs/ipfs.service';
import type { KoiosService } from 'src/koios/koios.service';
import { AddDrepAnalyticsEpoch1796220000000 } from 'src/migrations/1796220000000-AddDrepAnalyticsEpoch';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { MiscellaneousController } from 'src/miscellaneous/miscellaneous.controller';
import type { Metrics } from 'src/common/types';
import type { DRepAnalytics } from './drep-analytics.types';
import { DRepAnalyticsService } from './drep-analytics.service';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { AnalyticsService } from './analytics.service';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { DelegationAnalyticsService } from './delegation-analytics.service';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('DRep analytics with PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let local: DataSource;
  let analytics: DRepAnalyticsService;
  let controller: AnalyticsController;
  let directory: MiscellaneousService;
  const chain = {
    readGatewayGovernance: () =>
      Promise.resolve({
        source: 'dbsync',
        epoch: 100,
        block_height: 1,
        slot: 1,
        updated_at: '2026-12-01T10:00:00Z',
        data: { network: 'preview' },
        next_cursor: null,
      }),
  } as unknown as BlockfrostService;
  beforeEach(() => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetProfileMetricsCache();
  });

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`SET search_path = pg_temp;
      CREATE TEMP TABLE sync_state (key text, updated_at timestamptz);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY, hex text, active boolean,
        retired boolean DEFAULT false, voting_power_ada numeric, snapshot_epoch_no integer);
      CREATE TEMP TABLE drep_epoch_stake (drep_id text, epoch_no integer, amount_lovelace bigint,
        active boolean, snapshotted_at timestamptz DEFAULT '2026-12-01T10:00:00Z');
      CREATE TEMP TABLE governance_stake_epochs (body text, epoch_no integer, expected_members integer, complete boolean, captured_at timestamptz);
      CREATE TEMP TABLE governance_stake_epoch_members (body text, epoch_no integer, voter text, amount_lovelace bigint, active boolean);
      CREATE TEMP TABLE drep_stake_epoch_provenance (epoch_no integer, network text, expected_total_lovelace bigint);
      CREATE TEMP TABLE drep_delegators (stake_address text, drep_id text, amount_lovelace bigint, updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE proposals (id text PRIMARY KEY, ratified_epoch integer, dropped_epoch integer, expired_epoch integer, enacted_epoch integer, expiration_epoch integer, governance_type text, governance_description jsonb);
      CREATE TEMP TABLE proposal_votes (id bigserial, proposal_id text, voter text, voter_role text, vote text, voting_power_lovelace bigint, block_time timestamptz, updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE cardano_sync_completion (scope text, epoch integer, finished_at timestamptz);`);
    await new AddDrepAnalyticsEpoch1796220000000().up(runner);
    await runner.query(`INSERT INTO dreps (drep_id, hex, active, voting_power_ada, snapshot_epoch_no)
      SELECT 'drep-' || n, NULL, true, 1, 100 FROM generate_series(1,11) n;
      INSERT INTO dreps (drep_id, active, voting_power_ada, snapshot_epoch_no)
      VALUES ('drep_always_abstain', true, 1000, 100), ('drep_always_no_confidence', true, 2000, 100);
      INSERT INTO drep_epoch_stake(drep_id, epoch_no, amount_lovelace, active)
      SELECT drep_id, 100, voting_power_ada * 1000000, active FROM dreps;
      INSERT INTO drep_epoch_stake(drep_id, epoch_no, amount_lovelace, active)
      VALUES ('drep-1', 94, 1000000, true);
      INSERT INTO governance_stake_epochs VALUES ('drep', 92, 3, true, '2026-11-01Z'),
        ('drep', 93, 4, true, '2026-11-02Z'), ('drep', 100, 3, true, '2026-12-01Z');
      INSERT INTO drep_stake_epoch_provenance VALUES (92,'preview',45000000000000000),(93,'preview',0),(100,'preview',3);
      INSERT INTO governance_stake_epoch_members VALUES
        ('drep',92,'drep-1',44999999999999998,true),
        ('drep',92,'drep_always_abstain',1,true),
        ('drep',92,'drep_always_no_confidence',1,true),
        ('drep',100,'drep-1',1,true),
        ('drep',100,'drep_always_abstain',1,true),
        ('drep',100,'drep_always_no_confidence',1,true);
      INSERT INTO drep_analytics_epoch VALUES (100, 13, 13, '2026-12-01T11:00:00Z', 2, '2026-12-01T11:00:00Z');
      INSERT INTO drep_delegators (stake_address,drep_id,amount_lovelace) VALUES ('a','drep-1',1), ('a','drep-2',1), ('b','drep_always_abstain',1);
      INSERT INTO proposals (id, ratified_epoch, enacted_epoch) VALUES
        ('missing',91,NULL),('before',94,NULL),('voted',98,99),('zero',NULL,100),('open',NULL,NULL);
      INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,voting_power_lovelace) VALUES
        ('before','drep-1','drep','yes',1000000),('voted','drep-1','drep','yes',1000000),('open','drep-1','drep','yes',1000000);`);
    let tail: Promise<unknown> = Promise.resolve();
    local = {
      query: (sql: string, params?: unknown[]) => {
        const next = tail.then(
          () => runner.query(sql, params) as Promise<unknown>,
        );
        tail = next.catch(() => undefined);
        return next;
      },
    } as unknown as DataSource;
    const config = new ConfigService({ CARDANO_NETWORK: 'preview' });
    analytics = new DRepAnalyticsService(local, chain, config);
    controller = new AnalyticsController(
      analytics,
      {} as GovernanceActionAnalyticsService,
      {} as AnalyticsService,
      {} as VotingBodiesAnalyticsService,
      {} as DelegationAnalyticsService,
    );
    directory = new MiscellaneousService(
      local,
      chain,
      {} as IpfsService,
      {} as HttpService,
      {
        getTreasuryBalance: () => Promise.resolve({ balance: 1, epoch: 100 }),
      } as unknown as KoiosService,
    );
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('matches the directory at the latest exact epoch and excludes automatic options from concentration', async () => {
    const module = await Test.createTestingModule({
      controllers: [AnalyticsController, MiscellaneousController],
      providers: [
        { provide: DelegationAnalyticsService, useValue: {} },
        { provide: GovernanceActionAnalyticsService, useValue: {} },
        { provide: VotingBodiesAnalyticsService, useValue: {} },
        { provide: DRepAnalyticsService, useValue: analytics },
        { provide: AnalyticsService, useValue: {} },
        { provide: MiscellaneousService, useValue: directory },
      ],
    }).compile();
    const app = module.createNestApplication();
    let result: DRepAnalytics;
    let metrics: Metrics;
    try {
      await app.init();
      const server: unknown = app.getHttpServer();
      const [history, current] = await Promise.all([
        request(server as Server)
          .get('/analytics/dreps?from=90&to=110')
          .expect(200),
        request(server as Server)
          .get('/misc/metrics')
          .expect(200),
        request(server as Server)
          .get('/analytics/dreps?from=101&to=110')
          .expect(400),
      ]);
      result = history.body as DRepAnalytics;
      metrics = current.body as Metrics;
    } finally {
      await app.close();
    }
    expect(result.period).toEqual({ from: 90, to: 100 });
    expect(result.votingPower.points.at(-1)).toEqual({
      epoch: 100,
      delegatedToDReps: '11000000',
      alwaysAbstain: '1000000000',
      alwaysNoConfidence: '2000000000',
      total: '3011000000',
    });
    expect(result.votingPower.points.at(-1)?.delegatedToDReps).toBe(
      String(metrics.votingPower.delegatedToDReps * 1_000_000),
    );
    expect(metrics.votingPowerConcentration.top10).toBe(90.90909);
    expect(result.concentration.points.at(-1)).toEqual({
      epoch: 100,
      ...metrics.votingPowerConcentration,
    });
    expect(result.activeDReps.points).toEqual([
      { epoch: 100, count: metrics.totalActiveDReps },
    ]);
    expect(result.registeredDReps.points.at(-1)).toEqual({
      epoch: 100,
      count: metrics.totalRegisteredDReps,
    });
    expect(result.delegatingAddresses.points).toEqual([
      { epoch: 100, count: metrics.totalRegisteredStakeAddresses },
    ]);
    expect(result.turnout.latestEpoch).toBe(100);
    expect(result.turnout.rollingAverage.at(-1)).toEqual({
      epoch: 100,
      ...metrics.drepTurnout,
    });
  });
  it('uses complete epochs, leaves earlier counts blank and separates zero turnout from missing data', async () => {
    const result = await controller.dreps('95', '100');
    expect(result.votingPower.onRecordFromEpoch).toBe(92);
    expect(result.activeDReps.onRecordFromEpoch).toBe(100);
    expect((await controller.dreps('92', '93')).votingPower.points).toEqual([
      {
        epoch: 92,
        delegatedToDReps: '44999999999999998',
        alwaysAbstain: '1',
        alwaysNoConfidence: '1',
        total: '45000000000000000',
      },
    ]);
    const beforeCounts = await controller.dreps('90', '92');
    expect(beforeCounts.activeDReps.points).toEqual([]);
    expect(beforeCounts.turnout.points).toEqual([
      {
        actionId: 'missing',
        closedEpoch: 91,
        percentage: null,
        denominator: 'unavailable',
      },
    ]);
    expect(result.turnout.points).toEqual([
      {
        actionId: 'voted',
        closedEpoch: 98,
        percentage: 9.090909,
        denominator: 'current',
      },
      {
        actionId: 'zero',
        closedEpoch: 100,
        percentage: 0,
        denominator: 'epoch_snapshot',
      },
    ]);
    expect(result.turnout.rollingAverage[0]).toMatchObject({
      epoch: 98,
      percentage: 54.545455,
      actionCount: 2,
    });
  });
  it('reports the count source failure without losing the other series', async () => {
    const failing = {
      query: (sql: string, params?: unknown[]) =>
        sql.includes('drep_analytics_epoch')
          ? Promise.reject(new Error('fixture count read failure'))
          : local.query<unknown>(sql, params),
    } as unknown as DataSource;
    const service = new DRepAnalyticsService(
      failing,
      chain,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
    );
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const result = await service.getDReps('100', '100');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('fixture count read failure'),
    );
    warn.mockRestore();
    expect(result.activeDReps.status).toBe('unavailable');
    expect(result.votingPower.points).toHaveLength(1);
    expect(result.turnout.points).toHaveLength(1);
  });
});
