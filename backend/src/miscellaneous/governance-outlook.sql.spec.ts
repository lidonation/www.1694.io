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
import { DataSource, QueryRunner } from 'typeorm';
import { Test } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import request from 'supertest';
import type { Server } from 'node:http';
import { MiscellaneousController } from './miscellaneous.controller';
import { KoiosService } from 'src/koios/koios.service';
import { MiscellaneousService } from './miscellaneous.service';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { resetProfileMetricsCache } from 'src/governance/profile-metrics';
import type { Metrics } from 'src/common/types';
import { VOTING_OPTION_IDS } from 'src/governance/drep-stake.util';
import {
  OUTLOOK_STAKE_SQL,
  LIVE_PROPOSALS_SQL,
  ENACTED_WITHDRAWALS_SQL,
  getVotingPower,
  getStakeFreshness,
  sumEnactedWithdrawals,
  type StakeSnapshotRow,
} from './governance-outlook';

const databaseUrl = process.env.METRICS_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'Governance Outlook SQL (disposable PostgreSQL)',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    beforeAll(async () => {
      db = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
      }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      // Session-local tables shadow production names; never create persistent fixture tables.
      await runner.query(`CREATE TEMP TABLE dreps (
      drep_id text PRIMARY KEY, hex text, active boolean, voting_power_ada numeric,
      snapshot_epoch_no integer, updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE sync_state (key text PRIMARY KEY, last_processed_id bigint DEFAULT 0, updated_at timestamptz);
      CREATE TEMP TABLE drep_epoch_stake (
      drep_id text, epoch_no integer, amount_lovelace bigint, snapshotted_at timestamptz,
      active boolean DEFAULT true,
      UNIQUE(drep_id, epoch_no));
      CREATE TEMP TABLE proposals (
      id text DEFAULT gen_random_uuid()::text, governance_type text, governance_description jsonb,
      ratified_epoch integer, enacted_epoch integer, dropped_epoch integer,
      expired_epoch integer, expiration_epoch integer);
      CREATE TEMP TABLE proposal_votes (id bigint, proposal_id text, voter text,
        voter_role text, vote text, voting_power_lovelace bigint, block_time timestamptz, updated_at timestamptz);`);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      resetProfileMetricsCache();
    });
    beforeEach(async () => {
      vi.stubEnv('CARDANO_NETWORK', 'preview');
      resetProfileMetricsCache();
      await runner.query(
        'TRUNCATE dreps, drep_epoch_stake, proposals, sync_state',
      );
    });
    afterAll(async () => {
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
    });

    it('uses snapshot power and stored times, excludes inactive DReps, deduplicates aliases', async () => {
      await runner.query(`INSERT INTO dreps VALUES
      ('legacy', repeat('a',56), true, 999, 593, now()),
      ('cip129', '22'||repeat('A',56), true, 999, 594, now()),
      ('inactive', repeat('b',56), false, 999, 594, now()),
      ('drep_always_abstain', '', false, 4, 594, now()),
      ('drep_always_no_confidence', '', true, 5, 594, now());
      INSERT INTO drep_epoch_stake (drep_id,epoch_no,amount_lovelace,snapshotted_at) VALUES
      ('legacy',593,1000000,'2026-10-30T00:00:00Z'),
      ('cip129',594,2000001,'2026-11-01T00:00:00Z'),
      ('drep_always_abstain',594,4000000,'2026-11-01T00:00:00Z'),
      ('drep_always_no_confidence',594,5000000,'2026-11-01T00:00:00Z');`);
      const rows = await db.query<StakeSnapshotRow[]>(
        OUTLOOK_STAKE_SQL,
        [[...VOTING_OPTION_IDS]],
        runner,
      );
      const split = getVotingPower(rows);
      expect(split).toEqual({
        delegatedToDReps: 2.000001,
        alwaysAbstain: 4,
        alwaysNoConfidence: 5,
        total: 11.000001,
      });
      expect(getStakeFreshness(rows)).toEqual({
        epoch: 594,
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await runner.query(
        "INSERT INTO dreps VALUES ('unknown', '', true, 1, NULL, now())",
      );
      expect(
        getStakeFreshness(
          await db.query<StakeSnapshotRow[]>(
            OUTLOOK_STAKE_SQL,
            [[...VOTING_OPTION_IDS]],
            runner,
          ),
        ),
      ).toEqual({ epoch: null, updatedAt: null });
    });

    it('counts terminal lifecycle fields and the final eligible epoch correctly', async () => {
      await runner.query(`INSERT INTO proposals (ratified_epoch,enacted_epoch,dropped_epoch,expired_epoch,expiration_epoch) VALUES
      (NULL,NULL,NULL,NULL,594), (NULL,NULL,NULL,NULL,595), (NULL,NULL,NULL,NULL,NULL),
      (NULL,NULL,NULL,NULL,593), (594,NULL,NULL,NULL,600), (NULL,594,NULL,NULL,600),
      (NULL,NULL,594,NULL,600), (NULL,NULL,NULL,594,600);`);
      const [live] = await db.query<Array<{ count: string }>>(
        LIVE_PROPOSALS_SQL,
        [594],
        runner,
      );
      const [total] = await db.query<Array<{ count: string }>>(
        'SELECT count(*) FROM proposals',
        [],
        runner,
      );
      expect(Number(live.count)).toBe(3);
      expect(Number(live.count)).toBeLessThanOrEqual(Number(total.count));
    });

    it('withdrawn counts enacted treasury actions only, not pending/ratified/other actions', async () => {
      const description = JSON.stringify({
        tag: 'TreasuryWithdrawals',
        contents: [[['recipient', '1234567']], null],
      });
      await runner.query(
        `INSERT INTO proposals (governance_type,governance_description,enacted_epoch,ratified_epoch) VALUES
      ('treasury_withdrawals',$1,593,592), ('treasury_withdrawals',$1,NULL,594),
      ('treasury_withdrawals',$1,NULL,NULL), ('info_action',$1,594,593),
      ('treasury_withdrawals',$1,600,599)`,
        [description],
      );
      const rows = await db.query<Array<{ governance_description: unknown }>>(
        ENACTED_WITHDRAWALS_SQL,
        [594],
        runner,
      );
      expect(rows).toHaveLength(1);
      expect(sumEnactedWithdrawals(rows)).toBe(1.234567);
    });
    it('serves the real additive response at GET /misc/metrics with SQL-backed data', async () => {
      await runner.query(`ALTER TABLE dreps ADD COLUMN retired boolean DEFAULT false;
        CREATE TEMP TABLE drep_delegators (stake_address text, drep_id text,
          amount_lovelace bigint, updated_at timestamptz);`);
      await runner.query(`INSERT INTO dreps VALUES ('unknown','',true,1,NULL,now(),false);
        INSERT INTO proposals (governance_type,governance_description,enacted_epoch) VALUES
        ('treasury_withdrawals','{"tag":"TreasuryWithdrawals","contents":[[["recipient","1234567"]],null]}',594),
        ('info_action',NULL,NULL);`);
      let queryTail = Promise.resolve<unknown>(undefined);
      const database = {
        query: (sql: string, params?: unknown[]) => {
          const result = queryTail.then(() =>
            db.query<unknown>(sql, params, runner),
          );
          queryTail = result;
          return result;
        },
      };
      const chain = {
        readGatewayGovernance: () =>
          Promise.resolve({
            source: 'dbsync',
            epoch: 594,
            block_height: 1,
            slot: 1,
            updated_at: '2026-11-27T10:00:00Z',
            data: { network: 'preview' },
            next_cursor: null,
          }),
      };
      const koios = {
        getTreasuryBalance: () => Promise.resolve({ balance: 100, epoch: 594 }),
      };
      const service = new MiscellaneousService(
        database as unknown as DataSource,
        chain as unknown as BlockfrostService,
        {} as IpfsService,
        {} as HttpService,
        koios as unknown as KoiosService,
      );
      const module = await Test.createTestingModule({
        controllers: [MiscellaneousController],
        providers: [{ provide: MiscellaneousService, useValue: service }],
      }).compile();
      const app = module.createNestApplication();
      try {
        await app.init();
        const server: unknown = app.getHttpServer();
        const response = await request(server as Server)
          .get('/misc/metrics')
          .expect(200);
        const metrics = response.body as Metrics;
        expect(metrics.totalProposals).toBe(2);
        expect(metrics.liveProposals).toBeLessThanOrEqual(
          metrics.totalProposals,
        );
        expect(metrics.treasury).toEqual({
          balance: 100,
          epoch: 594,
          withdrawn: 1.234567,
        });
        expect(metrics.votingPower.total).toBeCloseTo(
          metrics.votingPower.delegatedToDReps +
            metrics.votingPower.alwaysAbstain +
            metrics.votingPower.alwaysNoConfidence,
          6,
        );
        expect(metrics.updatedAt).toBeNull();
        expect(metrics.votingPowerConcentration).toEqual({
          top10: 100,
          top25: 100,
          top50: 100,
          top100: 100,
        });
        expect(metrics.drepTurnout).toMatchObject({
          percentage: 0,
          actionCount: 1,
        });
      } finally {
        await app.close();
      }
    });
  },
);
