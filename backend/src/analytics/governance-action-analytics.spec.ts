import 'reflect-metadata';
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
import { getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Logger, type INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { governanceActionTypes } from '../governance-actions/governance-actions.schemas';
import { STATUS_SQL } from '../governance-actions/governance-actions.sql';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import type { GovernanceActionAnalytics } from './governance-action-analytics.types';

const tip = (epoch: number) => ({
  source: 'dbsync',
  epoch,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-03T10:00:00Z',
  data: { network: 'mainnet' },
  next_cursor: null,
});

const url = process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('governance action analytics SQL and HTTP', () => {
  let db: DataSource, runner: QueryRunner, app: INestApplication;
  const chain = {
    readGatewayGovernance: vi.fn(() => Promise.resolve(tip(515))),
  };
  const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
  let fail: 'proposals' | 'treasury_epochs' | null = null;
  let queries = 0;
  const read = async (from = 510, to = 514) => {
    const response = await request(app.getHttpServer() as Server)
      .get(`/analytics/governance-actions?from=${from}&to=${to}`)
      .expect(200);
    return response.body as GovernanceActionAnalytics;
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`SET search_path=pg_temp;
      CREATE TEMP TABLE cardano_sync_completion(scope text PRIMARY KEY,epoch int,finished_at timestamptz);
      CREATE TEMP TABLE proposals(id text,governance_type text,submission_epoch int,facts_version int DEFAULT 1,
        ratified_epoch int,enacted_epoch int,expired_epoch int,dropped_epoch int,expiration_epoch int);
      CREATE TEMP TABLE treasury_history_sync(network text,latest_epoch int,read_at timestamptz);
      CREATE TEMP TABLE treasury_epochs(network text,epoch int,deposits_proposal bigint);
    `);
    const module = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: DelegationAnalyticsService, useValue: {} },
        GovernanceActionAnalyticsService,
        { provide: AnalyticsService, useValue: {} },
        { provide: DRepAnalyticsService, useValue: {} },
        { provide: VotingBodiesAnalyticsService, useValue: {} },
        {
          provide: getDataSourceToken(),
          useValue: {
            query: async (sql: string, params: unknown[]) => {
              queries++;
              if (fail && sql.includes(fail))
                throw new Error('private database details');
              return runner.query(sql, params) as Promise<unknown>;
            },
          },
        },
        { provide: ConfigService, useValue: config },
        { provide: BlockfrostService, useValue: chain },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetProfileMetricsCache();
  });
  afterAll(async () => {
    await app?.close();
    await runner?.release();
    await db?.destroy();
  });
  beforeEach(async () => {
    fail = null;
    queries = 0;
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    resetProfileMetricsCache();
    chain.readGatewayGovernance.mockResolvedValue(tip(515));
    config.set('CARDANO_NETWORK', 'mainnet');
    await runner.query(`TRUNCATE proposals,cardano_sync_completion,treasury_epochs,treasury_history_sync;
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',515,'2026-12-03T10:00:00Z');
      INSERT INTO treasury_history_sync VALUES ('mainnet',515,'2026-12-03T09:00:00Z');
      INSERT INTO treasury_epochs SELECT 'mainnet',e,9007199254740993+e FROM generate_series(507,515) e;
      INSERT INTO treasury_epochs VALUES ('preview',514,123);
    `);
    for (const [type, stored] of Object.entries(governanceActionTypes)) {
      await runner.query(
        `INSERT INTO proposals(id,governance_type,submission_epoch,ratified_epoch,enacted_epoch,expired_epoch,dropped_epoch,expiration_epoch)
        VALUES ($1,$2,510,NULL,NULL,NULL,NULL,520),($1||'-expired',$2,511,NULL,NULL,513,NULL,512),
        ($1||'-dropped',$2,511,NULL,NULL,NULL,512,520)`,
        [type, stored],
      );
      if (type !== 'info')
        await runner.query(
          `INSERT INTO proposals(id,governance_type,submission_epoch,ratified_epoch,enacted_epoch,expiration_epoch)
        VALUES ($1||'-enacted',$2,509,512,513,520),($1||'-pending',$2,512,514,516,520)`,
          [type, stored],
        );
    }
  });
  it('R1/R2/R3/R6: reconciles seven cohorts, includes zero epochs, separates pending from voting and matches the list', async () => {
    const result = await read();
    expect(result.period).toMatchObject({ from: 510, to: 514, clamped: false });
    expect(result.actions.status).toBe('complete');
    expect(result.actions.onRecordFrom).toBe(507);
    const d = result.actions.data;
    expect(d.submitted).toHaveLength(5);
    expect(d.submitted[0].types).toHaveLength(7);
    for (const outcome of d.outcomes) {
      const submitted = d.submitted.reduce(
        (n, p) => n + p.types.find((t) => t.type === outcome.type).count,
        0,
      );
      expect(outcome.submitted).toBe(submitted);
      expect(
        outcome.enacted + outcome.expired + outcome.dropped + outcome.live,
      ).toBe(submitted);
    }
    expect(
      d.outcomes.find((t) => t.type === 'treasury-withdrawal'),
    ).toMatchObject({ enacted: 0, expired: 1, dropped: 1, live: 2 });
    expect(d.keyFigures).toMatchObject({
      submittedInPeriod: 27,
      submittedSince507: 33,
      inVotingNow: 7,
      treasuryWithdrawalsInVotingNow: 1,
      enactedInPeriod: 6,
      votingClosedInPeriod: 26,
      medianEpochsToEnactment: 4,
    });
    for (const p of d.inVoting) {
      // Project stored events to the epoch before calling the unchanged list expression.
      const rows = (await runner.query(
        `SELECT count(*)::int AS count FROM (SELECT id,expiration_epoch,
        CASE WHEN enacted_epoch <= $1 THEN enacted_epoch END enacted_epoch,
        CASE WHEN ratified_epoch <= $1 THEN ratified_epoch END ratified_epoch,
        CASE WHEN expired_epoch <= $1 THEN expired_epoch END expired_epoch,
        CASE WHEN dropped_epoch <= $1 THEN dropped_epoch END dropped_epoch
        FROM proposals WHERE submission_epoch <= $1) p WHERE (${STATUS_SQL})='voting'`,
        [p.epoch],
      )) as { count: number }[];
      expect(p.count).toBe(rows[0].count);
    }
    expect(queries).toBe(2);
  });
  it('R4: enacted cohort includes earlier submissions, exact durations, even medians, empty/info types', async () => {
    await runner.query(`INSERT INTO proposals(id,governance_type,submission_epoch,ratified_epoch,enacted_epoch)
      VALUES ('second','parameter_change',507,510,512)`);
    const d = (await read()).actions.data;
    expect(d.timing.actions).toContainEqual({
      actionId: 'parameter-change-enacted',
      type: 'parameter-change',
      submittedEpoch: 509,
      ratifiedEpoch: 512,
      enactedEpoch: 513,
      epochsToRatification: 3,
      epochsToEnactment: 4,
    });
    expect(
      d.timing.byType.find((t) => t.type === 'parameter-change'),
    ).toMatchObject({
      count: 2,
      epochsToRatification: 3,
      epochsToEnactment: 4.5,
    });
    expect(d.timing.byType.find((t) => t.type === 'info')).toMatchObject({
      canEnact: false,
      count: 0,
      epochsToEnactment: null,
    });
    expect((await read(507, 508)).actions.data.timing.overall).toEqual({
      count: 0,
      epochsToRatification: null,
      epochsToEnactment: null,
    });
  });
  it('R2/R3: historical outcomes hide later events; expiry starts after the last eligible epoch', async () => {
    const d = (await read(510, 512)).actions.data;
    expect(d.outcomes.find((t) => t.type === 'info')).toMatchObject({
      submitted: 3,
      expired: 0,
      dropped: 1,
      live: 2,
    });
    expect(d.inVoting.find((t) => t.epoch === 512).count).toBe(20);
    expect(
      (await read(510, 513)).actions.data.outcomes.find(
        (t) => t.type === 'info',
      ).expired,
    ).toBe(1);
  });
  it('R5: exact stored pots, not voting times deposit; network scoped and gap aware', async () => {
    const result = await read();
    expect(result.depositsLocked.data.at(-1)).toEqual({
      epoch: 514,
      amount: '9007199254741507',
    });
    await runner.query('DELETE FROM treasury_epochs WHERE epoch=512');
    const gap = await read();
    expect(gap.depositsLocked.status).toBe('partial');
    expect(gap.depositsLocked.data.map((p) => p.epoch)).toEqual([
      510, 511, 513, 514,
    ]);
    config.set('CARDANO_NETWORK', 'preview');
    expect((await read()).depositsLocked.status).toBe('unavailable');
  });
  it('R1/R7: before-record returns no rows and 507; future clamp/default and invalid inputs', async () => {
    const old = await read(400, 450);
    expect(old.actions.onRecordFrom).toBe(507);
    expect(old.actions.data.submitted).toEqual([]);
    expect(old.actions.data.timing.actions).toEqual([]);
    expect(old.depositsLocked.data).toEqual([]);
    expect((await read(510, 900)).period).toMatchObject({
      to: 515,
      requestedTo: 900,
      clamped: true,
    });
    const defaultResponse = await request(app.getHttpServer() as Server)
      .get('/analytics/governance-actions')
      .expect(200);
    expect(
      (defaultResponse.body as GovernanceActionAnalytics).period,
    ).toMatchObject({ from: 443, to: 515 });
    for (const query of [
      'from=4&to=3',
      'from=-1',
      'to=x',
      'from=1&from=2',
      'to=2147483648',
      'from=600&to=900',
    ])
      await request(app.getHttpServer() as Server)
        .get('/analytics/governance-actions?' + query)
        .expect(400);
    chain.readGatewayGovernance.mockResolvedValue(tip(10000));
    resetProfileMetricsCache();
    await request(app.getHttpServer() as Server)
      .get('/analytics/governance-actions?from=0&to=9999')
      .expect(400);
  });
  it('R7: stale actions stop at receipt; facts-backfill/row updates are not successful syncs', async () => {
    await runner.query(`UPDATE cardano_sync_completion SET epoch=512;
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:facts-backfill',515,now())`);
    const r = await read();
    expect(r.actions.status).toBe('partial');
    expect(r.actions.source).toMatchObject({
      latestEpoch: 512,
      readAtKind: 'successful_sync',
    });
    expect(r.actions.data.throughEpoch).toBe(512);
    expect(r.actions.data.submitted.at(-1).epoch).toBe(512);
    expect(r.actions.data.keyFigures.nowEpoch).toBe(512);
    expect(r.actions.data.timing.actions).toEqual([]);
    expect(r.depositsLocked.status).toBe('complete');
  });
  it('R7: independent failures and missing facts/receipts never fabricate zeros', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      fail = 'treasury_epochs';
      const r = await read();
      expect(r.actions.status).toBe('complete');
      expect(r.depositsLocked).toMatchObject({
        status: 'unavailable',
        data: null,
      });
      fail = 'proposals';
      const p = await read();
      expect(p.actions.data).toBeNull();
      expect(p.depositsLocked.status).toBe('complete');
      expect(JSON.stringify(p)).not.toContain('private database');
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('private database details'),
      );
      fail = null;
      await runner.query(
        `UPDATE proposals SET facts_version=0 WHERE id='info'`,
      );
      expect((await read()).actions.data).toBeNull();
      await runner.query('DELETE FROM cardano_sync_completion');
      expect((await read()).actions.data).toBeNull();
    } finally {
      log.mockRestore();
    }
  });
  it('R2/R6: seeded mixed cohorts reconcile in multiple windows and retain empty types', async () => {
    await runner.query('TRUNCATE proposals');
    let seed = 485;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 8;
    };
    for (let i = 0; i < 80; i++) {
      const type = Object.values(governanceActionTypes)[next() % 6];
      const submitted = 507 + (next() % 8);
      const end = submitted + 1 + (next() % 3);
      const state = next() % 4;
      await runner.query(
        `INSERT INTO proposals(id,governance_type,submission_epoch,ratified_epoch,enacted_epoch,expired_epoch,dropped_epoch,expiration_epoch)
        VALUES ($1,$2,$3,$4,$5,$6,$7,520)`,
        [
          String(i),
          type,
          submitted,
          state === 0 ? end : null,
          state === 0 ? end + 1 : null,
          state === 1 ? end : null,
          state === 2 ? end : null,
        ],
      );
    }
    for (const [from, to] of [
      [507, 510],
      [509, 513],
      [511, 515],
    ]) {
      const d = (await read(from, to)).actions.data;
      expect(d.outcomes.find((p) => p.type === 'info')).toEqual({
        type: 'info',
        submitted: 0,
        enacted: 0,
        expired: 0,
        dropped: 0,
        live: 0,
      });
      for (const row of d.outcomes)
        expect(row.enacted + row.expired + row.dropped + row.live).toBe(
          row.submitted,
        );
      expect(d.outcomes.reduce((sum, row) => sum + row.submitted, 0)).toBe(
        d.keyFigures.submittedInPeriod,
      );
    }
  });
  it('R7: missing/unknown facts and invalid timing fail closed; deposits remain independent', async () => {
    for (const update of [
      'submission_epoch=NULL',
      "governance_type='unknown'",
      'ratified_epoch=NULL,enacted_epoch=513',
    ]) {
      await runner.query(
        `BEGIN; UPDATE proposals SET ${update} WHERE id='parameter-change-enacted'`,
      );
      try {
        const r = await read();
        expect(r.actions.status).toBe('unavailable');
        expect(r.actions.data).toBeNull();
        expect(r.depositsLocked.status).toBe('complete');
      } finally {
        await runner.query('ROLLBACK');
      }
    }
    await runner.query('UPDATE treasury_history_sync SET latest_epoch=512');
    const r = await read();
    expect(r.depositsLocked.status).toBe('partial');
    expect(r.depositsLocked.data.at(-1).epoch).toBe(512);
    config.set('CARDANO_NETWORK', 'testnet');
    await request(app.getHttpServer() as Server)
      .get('/analytics/governance-actions')
      .expect(503);
  });
  it('R7: falls back to receipt horizon when chain is down, or returns 503 when neither exists', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      chain.readGatewayGovernance.mockRejectedValue(new Error('offline'));
      expect((await read()).period.horizonSource).toBe('proposals_sync');
      await runner.query('DELETE FROM cardano_sync_completion');
      resetProfileMetricsCache();
      await request(app.getHttpServer() as Server)
        .get('/analytics/governance-actions')
        .expect(503);
    } finally {
      log.mockRestore();
    }
  });
});
