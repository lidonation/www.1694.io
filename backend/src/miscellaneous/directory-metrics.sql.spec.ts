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
import {
  CLOSED_ACTIONS_SQL,
  TURNOUT_STAKE_SQL,
  TURNOUT_VOTES_SQL,
  getTurnout,
  type ClosedAction,
  type EpochStakeRow,
  type TurnoutVote,
} from './directory-metrics';
import { MiscellaneousService } from './miscellaneous.service';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { IpfsService } from 'src/ipfs/ipfs.service';
import type { HttpService } from '@nestjs/axios';
import type { KoiosService } from 'src/koios/koios.service';
import { resetProfileMetricsCache } from 'src/governance/profile-metrics';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('directory metrics SQL (disposable PostgreSQL)', () => {
  let db: DataSource;
  let runner: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE TEMP TABLE sync_state (key text, updated_at timestamptz);
      CREATE TEMP TABLE dreps (
      drep_id text PRIMARY KEY, hex text, active boolean, retired boolean DEFAULT false,
      voting_power_ada numeric, snapshot_epoch_no integer);
      CREATE TEMP TABLE drep_epoch_stake (
      drep_id text, epoch_no integer, amount_lovelace bigint, active boolean,
      snapshotted_at timestamptz DEFAULT now());
      CREATE TEMP TABLE drep_delegators (stake_address text,drep_id text,amount_lovelace bigint,updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE proposals (id text PRIMARY KEY,ratified_epoch integer,dropped_epoch integer,expired_epoch integer,enacted_epoch integer,expiration_epoch integer,governance_type text,governance_description jsonb);
      CREATE TEMP TABLE proposal_votes (id bigserial,proposal_id text,voter text,voter_role text,vote text,voting_power_lovelace bigint,block_time timestamptz,updated_at timestamptz DEFAULT now());`);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetProfileMetricsCache();
  });
  beforeEach(async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
    await runner.query(`TRUNCATE dreps,drep_epoch_stake,drep_delegators,proposals,proposal_votes;
    INSERT INTO dreps (drep_id,hex,active,voting_power_ada,snapshot_epoch_no) VALUES
    ('old',repeat('a',56),true,999,100),('new','22'||repeat('A',56),true,999,100),
    ('other',repeat('b',56),true,999,100),('inactive',repeat('c',56),false,1000,100),
    ('drep_always_abstain','',true,1000000,100),('drep_always_no_confidence','',true,1000000,100);
    INSERT INTO drep_epoch_stake (drep_id,epoch_no,amount_lovelace,active) VALUES
    ('old',100,60000000,true),('new',100,60000000,true),('other',100,40000000,true),
    ('inactive',100,1000000000,false),('drep_always_abstain',100,999999999999,true);
    INSERT INTO proposals (id,ratified_epoch,dropped_epoch,expired_epoch) VALUES
    ('a',100,101,NULL),('b',NULL,95,NULL),('old',NULL,NULL,94),('future',101,NULL,NULL),('open',NULL,NULL,NULL);
    INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,voting_power_lovelace,updated_at) VALUES
    ('a','old','drep','no',10000000,'2026-10-01'),('a','new','drep','abstain',60000000,'2026-10-02'),
    ('a','other','spo','yes',40000000,'2026-10-02'),('a','member','constitutional_committee','yes',9999999999,'2026-10-02'),
    ('b','other','DRep','yes',25000000,'2026-10-01'),('old','other','drep','yes',40000000,'2026-10-01');`);
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  const load = async () => {
    const actions = await db.query<ClosedAction[]>(
      CLOSED_ACTIONS_SQL,
      [100],
      runner,
    );
    const votes = await db.query<TurnoutVote[]>(
      TURNOUT_VOTES_SQL,
      [100],
      runner,
    );
    const history = await db.query<EpochStakeRow[]>(
      TURNOUT_STAKE_SQL,
      [100],
      runner,
    );
    return { actions, votes, history };
  };
  it('uses earliest closure, six inclusive epochs, abstain and latest alias vote; excludes pool/committee', async () => {
    const { actions, votes, history } = await load();
    expect(actions.map((a) => a.id).sort()).toEqual(['a', 'b']);
    expect(votes).toHaveLength(3);
    const result = getTurnout(
      actions,
      votes,
      history,
      [
        {
          drep_id: 'current',
          hex: '',
          amount_lovelace: '100000000',
          snapshot_epoch_no: 100,
          snapshotted_at: null,
        },
      ],
      100,
    );
    expect(result).toMatchObject({
      percentage: 42.5,
      actionCount: 2,
      voteCount: 2,
      storedPowerVoteCount: 2,
      denominator: 'mixed',
    });
  });
  it('orders alias votes by on-chain vote time, not by the last sync update', async () => {
    await runner.query(`UPDATE proposal_votes SET block_time='2026-10-05', updated_at='2026-10-01' WHERE voter='old';
      UPDATE proposal_votes SET block_time='2026-10-02', updated_at='2026-10-09' WHERE voter='new';`);
    const { actions, votes, history } = await load();
    const result = getTurnout(
      actions.filter((a) => a.id === 'a'),
      votes,
      history,
      [],
      100,
    );
    expect(result).toMatchObject({ percentage: 10, voteCount: 1 });
  });
  it('recovers null vote power from closing-epoch snapshots across aliases, never today’s amount', async () => {
    await runner.query(
      "UPDATE proposal_votes SET voting_power_lovelace=NULL WHERE voter IN ('old','new')",
    );
    const { actions, votes, history } = await load();
    expect(getTurnout(actions, votes, history, [], 100)).toMatchObject({
      percentage: null,
      storedPowerVoteCount: 1,
      missingPowerVoteCount: 0,
    });
    const onlyA = getTurnout(
      actions.filter((a) => a.id === 'a'),
      votes,
      history,
      [],
      100,
    );
    expect(onlyA).toMatchObject({
      percentage: 60,
      storedPowerVoteCount: 0,
      missingPowerVoteCount: 0,
    });
  });
  it('returns additive figures from the service, preserves distinct addresses including indexed automatic options and caches SQL', async () => {
    await runner.query(`INSERT INTO drep_delegators (stake_address,drep_id,amount_lovelace) VALUES
      ('s1','old',1),('s1','new',1),('s2','drep_always_abstain',2);`);
    let calls = 0;
    let tail = Promise.resolve<unknown>(undefined);
    const query = (sql: string, params?: unknown[]) => {
      calls++;
      const result = tail.then(() => db.query<unknown>(sql, params, runner));
      tail = result;
      return result;
    };
    const service = new MiscellaneousService(
      { query } as unknown as DataSource,
      {
        readGatewayGovernance: () =>
          Promise.resolve({
            source: 'dbsync',
            epoch: 100,
            block_height: 1,
            slot: 1,
            updated_at: '2026-10-10T00:00:00Z',
            data: { network: 'preview' },
            next_cursor: null,
          }),
      } as unknown as BlockfrostService,
      {} as IpfsService,
      {} as HttpService,
      {
        getTreasuryBalance: () => Promise.resolve({ balance: 5, epoch: 100 }),
      } as unknown as KoiosService,
    );
    const metrics = await service.getMetrics();
    expect(metrics.totalRegisteredStakeAddresses).toBe(2);
    expect(metrics.treasury).toMatchObject({ balance: 5, epoch: 100 });
    expect(metrics.votingPower.delegatedToDReps).toBe(100);
    expect(metrics.votingPowerConcentration).toEqual({
      top10: 100,
      top25: 100,
      top50: 100,
      top100: 100,
    });
    expect(metrics.drepTurnout).toMatchObject({
      percentage: 42.5,
      actionCount: 2,
      denominator: 'mixed',
    });
    const loaded = calls;
    expect(await service.getMetrics()).toEqual(metrics);
    expect(calls).toBe(loaded);
  });
});
