import 'reflect-metadata';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource, type QueryRunner } from 'typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import { bech32 } from 'bech32';
import { TALLY_VOTES_SQL } from '../governance/governance-tally-source';
import { resetCommitteeGatewayCache } from '../governance/committee-gateway';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { VotingBodiesAnalytics } from './voting-bodies-analytics.types';

const key = (prefix: string, header: number, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(Buffer.from([header, ...Array<number>(28).fill(fill)])),
    128,
  );
const cold = { a: key('cc_cold', 0x12, 1), b: key('cc_cold', 0x12, 2) };
const expired = key('cc_cold', 0x12, 3);
const hot = {
  a: key('cc_hot', 0x02, 1),
  oldA: key('cc_hot', 0x02, 4),
  b: key('cc_hot', 0x02, 2),
  expired: key('cc_hot', 0x02, 3),
};
const envelope = (data: unknown) => ({
  source: 'dbsync',
  epoch: 100,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-03T10:00:00Z',
  data,
  next_cursor: null,
});
const member = (coldId: string, hotId: string, expiration: number) => ({
  cold_id: coldId,
  cold_has_script: false,
  status: 'authorized',
  expiration_epoch: expiration,
  hot_id: hotId,
  hot_has_script: false,
});
const committeeAt = (epoch: number) => ({
  epoch,
  no_confidence: false,
  quorum: { numerator: '2', denominator: '3' },
  proposal_id: null,
  members: [
    member(cold.a, epoch < 99 ? hot.oldA : hot.a, 110),
    member(cold.b, hot.b, 120),
    member(expired, hot.expired, 98),
  ],
});

const url = process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('Voting bodies analytics PostgreSQL and HTTP', () => {
  let db: DataSource,
    runner: QueryRunner,
    local: DataSource,
    app: INestApplication,
    service: VotingBodiesAnalyticsService,
    dreps: DRepAnalyticsService;
  let fail: string | null = null;
  let committeeFails = false;
  const chain = {
    readGatewayGovernance: vi.fn((route: string, q?: { epoch: number }) => {
      if (route === 'tip')
        return Promise.resolve(envelope({ network: 'preview' }));
      if (committeeFails || q === undefined)
        return Promise.reject(new Error('injected committee failure'));
      return Promise.resolve(envelope(committeeAt(q.epoch)));
    }),
    getEpochParameters: vi.fn((epoch: number) =>
      Promise.resolve({
        epoch,
        protocol_major_ver: 10,
        committee_min_size: 2,
        dvt_treasury_withdrawal: 0.67,
        dvt_p_p_gov_group: 0.67,
        dvt_p_p_network_group: 0.67,
        pvtpp_security_group: 0.51,
      }),
    ),
  };
  const config = new ConfigService({ CARDANO_NETWORK: 'preview' });
  const calls: string[] = [];
  const server = () => app.getHttpServer() as Server;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`SET search_path=pg_temp;
      CREATE TEMP TABLE proposals (id text PRIMARY KEY, governance_type text,governance_description jsonb,
        ratified_epoch int,enacted_epoch int,dropped_epoch int,expired_epoch int,expiration_epoch int);
      CREATE TEMP TABLE proposal_votes (id bigserial,proposal_id text,voter text,voter_role text,vote text,voting_power_lovelace bigint,
        vote_epoch int,block_time timestamptz,block_slot bigint,tx_index int,updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE dreps (drep_id text,hex text,voting_power_ada numeric,snapshot_epoch_no int,active boolean,retired boolean);
      CREATE TEMP TABLE drep_epoch_stake (drep_id text,epoch_no int,amount_lovelace bigint,active boolean,snapshotted_at timestamptz DEFAULT now());
      CREATE TEMP TABLE drep_delegators (stake_address text);
      CREATE TEMP TABLE governance_stake_epochs (body text,epoch_no int,expected_members int,complete boolean,source text,captured_at timestamptz DEFAULT now());
      CREATE TEMP TABLE governance_stake_epoch_members (body text,epoch_no int,voter text,amount_lovelace bigint,active boolean,default_vote text);
      CREATE TEMP TABLE drep_stake_epoch_provenance (epoch_no int,network text,expected_total_lovelace bigint);
      CREATE TEMP TABLE drep_analytics_epoch (epoch_no int,registered_dreps int,active_dreps int,counts_observed_at timestamptz,delegating_addresses int,delegators_observed_at timestamptz);
      CREATE TEMP TABLE cardano_sync_completion (scope text,epoch int,finished_at timestamptz);`);
    let tail: Promise<unknown> = Promise.resolve();
    local = {
      query: async (sql: string, params?: unknown[]) => {
        calls.push(sql);
        if (sql === fail) throw new Error('injected source failure');
        const next = tail.then(
          () => runner.query(sql, params) as Promise<unknown[]>,
        );
        tail = next.catch(() => undefined);
        return next;
      },
    } as unknown as DataSource;
    // DRep analytics read the gateway; this fixture stands in for its turnout.
    const series = {
      source: 'fixture',
      status: 'complete' as const,
      onRecordFromEpoch: 99,
      latestEpoch: 99,
      updatedAt: null,
      points: [],
    };
    dreps = {
      getDReps: () =>
        Promise.resolve({
          period: { from: 99, to: 99 },
          chainEpoch: 99,
          votingPower: series,
          concentration: series,
          activeDReps: series,
          registeredDReps: series,
          delegatingAddresses: series,
          turnout: {
            ...series,
            rollingAverage: [],
            points: [
              {
                actionId: 'info',
                closedEpoch: 99,
                percentage: 50,
                denominator: 'epoch_snapshot' as const,
              },
            ],
          },
        }),
    } as unknown as DRepAnalyticsService;
    service = new VotingBodiesAnalyticsService(
      local,
      chain as unknown as BlockfrostService,
      config,
      dreps,
    );
    const module = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: DelegationAnalyticsService, useValue: {} },
        { provide: VotingBodiesAnalyticsService, useValue: service },
        { provide: GovernanceActionAnalyticsService, useValue: {} },
        { provide: DRepAnalyticsService, useValue: dreps },
        { provide: AnalyticsService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'preview');
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
    resetCommitteeGatewayCache(chain as unknown as BlockfrostService);
    fail = null;
    committeeFails = false;
    calls.length = 0;
    await runner.query(`TRUNCATE proposals,proposal_votes,dreps,drep_epoch_stake,governance_stake_epochs,governance_stake_epoch_members,cardano_sync_completion;
      INSERT INTO proposals VALUES ('info','info_action',null,99,null,null,null,110),('param','parameter_change','{"committee_min_size":5}',99,null,null,null,110),('security','parameter_change','{"max_tx_size":100}',99,null,null,null,110),('treasury','treasury_withdrawals',null,99,null,null,null,110),('open','info_action',null,null,null,null,null,110);
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',100,'2026-12-03T10:00:00Z');
      INSERT INTO dreps VALUES ('one',null,100,100,true,false),('two',null,100,100,true,false);
      INSERT INTO drep_epoch_stake(drep_id,epoch_no,amount_lovelace,active) VALUES ('one',99,100,true),('two',99,100,true);
      INSERT INTO governance_stake_epochs(body,epoch_no,expected_members,complete,source) VALUES ('spo',99,1,true,'fixture');
      INSERT INTO governance_stake_epoch_members VALUES ('spo',99,repeat('a',56),1000,true,'none');
      INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,voting_power_lovelace,vote_epoch,block_time,block_slot,tx_index) VALUES
      ('info','one','drep','yes',50,99,'2026-12-01Z',10,0),('info','two','drep','no',50,99,'2026-12-01Z',10,0),
      ('info','${hot.oldA}','constitutional_committee','yes',null,98,'2026-12-01Z',10,0),('info','${hot.a}','constitutional_committee','abstain',null,99,'2026-12-01Z',11,0),('info','${hot.expired}','constitutional_committee','no',null,99,'2026-12-01Z',10,0),
      ('info',repeat('a',56),'spo','yes',500,99,'2026-12-01Z',10,0),('open','one','drep','yes',50,99,'2026-12-01Z',10,0);`);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
    await runner?.release();
    await db?.destroy();
  });
  it('serves the real route with canonical eligibility, closing epochs, seats, terms and DRep parity', async () => {
    const response = await request(server())
      .get('/analytics/voting-bodies?from=99&to=99')
      .expect(200);
    const body = response.body as VotingBodiesAnalytics;
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(body.closedActions).toBe(4);
    const info = body.turnout.points.filter((p) => p.actionId === 'info');
    expect(info.map((p) => p.body)).toEqual(['drep', 'spo', 'committee']);
    expect(
      body.turnout.points
        .filter((p) => p.actionId === 'param')
        .map((p) => p.body),
    ).toEqual(['drep', 'committee']);
    expect(
      body.turnout.points
        .filter((p) => p.actionId === 'treasury')
        .map((p) => p.body),
    ).toEqual(['drep', 'committee']);
    expect(
      body.turnout.points.find((p) => p.actionId === 'open'),
    ).toBeUndefined();
    const drep = await dreps.getDReps('99', '99');
    expect(info[0].turnout).toBe(
      drep.turnout.points.find((p) => p.actionId === 'info')?.percentage,
    );
    expect(info[0]).toMatchObject({ yes: 50, no: 50, abstain: 0, turnout: 50 });
    expect(info[1].turnout).toBe(50);
    expect(info[2]).toMatchObject({ yes: 0, no: 0, abstain: 100, turnout: 50 });
    expect(body.committee.points[0]).toMatchObject({
      epoch: 99,
      seated: 2,
      minimumSize: 2,
      members: [
        { coldCredential: cold.a, termEnd: 110 },
        { coldCredential: cold.b, termEnd: 120 },
      ],
    });
    expect(
      body.votesByType.points.find(
        (p) => p.type === 'parameter_change' && p.body === 'spo',
      ),
    ).toMatchObject({ closedActions: 2, eligibleActions: 1, votedActions: 1 });
    expect(body.coverage.poolSnapshotsFromEpoch).toBe(99);
  });
  it('validates and clamps periods just like DRep analytics', async () => {
    const response = await request(server())
      .get('/analytics/voting-bodies?to=1000')
      .expect(200);
    expect((response.body as VotingBodiesAnalytics).period).toEqual({
      from: 28,
      to: 100,
    });
    for (const query of [
      'from=abc',
      'from=101&to=99',
      'from=-1',
      'from=90&from=91',
    ])
      await request(server())
        .get(`/analytics/voting-bodies?${query}`)
        .expect(400);
    const early = await request(server())
      .get('/analytics/voting-bodies?from=0&to=10')
      .expect(200);
    expect(
      (early.body as VotingBodiesAnalytics).turnout.onRecordFromEpoch,
    ).toBe(99);
    expect((early.body as VotingBodiesAnalytics).turnout.points).toEqual([]);
  });
  it('bounds round trips and does not issue one SQL query per action', async () => {
    await runner.query(
      `INSERT INTO proposals SELECT 'bulk-'||n,'info_action',null,99,null,null,null,110 FROM generate_series(1,100) n`,
    );
    calls.length = 0;
    await service.getVotingBodies(99, 99);
    expect(calls.filter((s) => s === TALLY_VOTES_SQL)).toHaveLength(1);
    expect(calls.length).toBeLessThan(20);
  });
  it('leaves pool turnout unavailable for incomplete epochs with the reason', async () => {
    await runner.query(`UPDATE governance_stake_epochs SET complete=false`);
    // A fresh data-source identity avoids intentionally cached immutable complete snapshots.
    const fresh = {
      query: (sql: string, params?: unknown[]) => local.query(sql, params),
    } as unknown as DataSource;
    const endpoint = new VotingBodiesAnalyticsService(
      fresh,
      chain as unknown as BlockfrostService,
      config,
      dreps,
    );
    const body = await endpoint.getVotingBodies(99, 99);
    expect(body.turnout.points.find((p) => p.body === 'spo')).toMatchObject({
      turnout: null,
    });
    expect(
      body.turnout.points.find((p) => p.body === 'spo')?.reasons,
    ).toContain('complete_pool_snapshot_unavailable');
    expect(body.coverage.poolSnapshotsFromEpoch).toBeNull();
  });
  it('isolates a failed committee source from cast vote shares and DRep turnout', async () => {
    committeeFails = true;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const body = await service.getVotingBodies(99, 99);
    expect(body.committee).toMatchObject({
      status: 'partial',
      onRecordFromEpoch: null,
      latestEpoch: null,
    });
    expect(
      body.turnout.points.find(
        (p) => p.body === 'drep' && p.actionId === 'info',
      )?.turnout,
    ).toBe(50);
    expect(
      body.turnout.points.find((p) => p.body === 'committee')?.turnout,
    ).toBeNull();
    vi.restoreAllMocks();
  });
  it('isolates a failed votes source from committee seats', async () => {
    fail = TALLY_VOTES_SQL;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const body = await service.getVotingBodies(99, 99);
    expect(body.turnout.status).toBe('unavailable');
    expect(body.votesByType.status).toBe('unavailable');
    expect(body.committee.points[0].seated).toBe(2);
    vi.restoreAllMocks();
  });
  it('does not silently substitute mainnet snapshots on preview or latest parameters for history', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'mainnet');
    const body = await service.getVotingBodies(99, 99);
    expect(body.committee.status).toBe('unavailable');
  });
  it('marks source lag and exact-epoch parameter misses without changing cast shares', async () => {
    await runner.query(`UPDATE cardano_sync_completion SET epoch=98`);
    const mismatchedChain = {
      ...chain,
      getEpochParameters: (_epoch: number) =>
        Promise.resolve({
          epoch: 100,
          protocol_major_ver: 10,
          committee_min_size: 7,
        }),
    };
    const endpoint = new VotingBodiesAnalyticsService(
      local,
      mismatchedChain as unknown as BlockfrostService,
      config,
      dreps,
    );
    const body = await endpoint.getVotingBodies(99, 99);
    expect(body.turnout.status).toBe('partial');
    expect(body.turnout.latestEpoch).toBe(98);
    expect(body.committee.points[0].minimumSize).toBeNull();
    expect(body.committee.points[0].reasons).toContain(
      'committee_minimum_size_unavailable',
    );
    expect(
      body.turnout.points.find(
        (p) => p.actionId === 'info' && p.body === 'drep',
      )?.yes,
    ).toBe(50);
  });
  it('does not upgrade partial DRep source evidence to complete', async () => {
    const original = await dreps.getDReps('99', '99');
    vi.spyOn(dreps, 'getDReps').mockResolvedValue({
      ...original,
      turnout: { ...original.turnout, status: 'partial' },
    });
    const body = await service.getVotingBodies(99, 99);
    expect(body.turnout.status).toBe('partial');
    expect(
      body.turnout.points.find((p) => p.body === 'drep')?.reasons,
    ).toContain('drep_turnout_source_partial');
    vi.restoreAllMocks();
  });
  it('returns 503 instead of inventing a chain horizon', async () => {
    chain.readGatewayGovernance.mockRejectedValueOnce(new Error('offline'));
    await request(server()).get('/analytics/voting-bodies').expect(503);
  });
});
