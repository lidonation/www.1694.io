import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { getProfileMetrics, resetProfileMetricsCache } from './profile-metrics';
import { loadStakeVoter } from 'src/voter/stake-voter';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('profile metrics and delegation with PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let source: DataSource;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    let tail = Promise.resolve<unknown>(undefined);
    source = {
      query: (sql: string, params?: unknown[]) => {
        const result = tail.then(() => runner.query(sql, params));
        tail = result;
        return result;
      },
    } as DataSource;
    await runner.query(`CREATE TEMP TABLE dreps (drep_id text, hex text, active boolean, metadata jsonb, has_script boolean, voting_power_ada numeric, snapshot_epoch_no integer);
      CREATE TEMP TABLE drep_epoch_stake (drep_id text, epoch_no integer, amount_lovelace bigint, snapshotted_at timestamptz);
      CREATE TEMP TABLE drep_delegators (stake_address text, drep_id text, amount_lovelace bigint, updated_at timestamptz);
      CREATE TEMP TABLE drep_timeline_event (id bigserial, drep_id text, stake_address text, metadata jsonb, timestamp timestamptz, tx_hash text, epoch integer, slot bigint, event_type text);
      INSERT INTO dreps VALUES ('drep',repeat('a',56),true,NULL,false,10,20),('alias','22'||repeat('a',56),true,NULL,false,10,20),
        ('drep_always_abstain','',true,NULL,false,2,20),('drep_always_no_confidence','',true,NULL,false,3,20);
      INSERT INTO drep_epoch_stake VALUES ('drep',19,0,now()),('drep',20,10000000,now());
      INSERT INTO drep_delegators VALUES ('stake','drep',0,now()),('stake','alias',0,now()),('other','drep_always_abstain',2000000,now());
      INSERT INTO drep_timeline_event (drep_id,stake_address,epoch,slot,tx_hash,event_type) VALUES
        ('drep','stake',10,100,'first','delegation'),('drep_always_abstain','stake',11,110,'automatic','delegation'),('drep','stake',12,120,'second','delegation');`);
  });
  afterEach(() => {
    resetProfileMetricsCache();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await runner?.release();
    await db?.destroy();
  });
  it('returns alias-deduplicated share totals and an exact previous-epoch zero', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    const chain = {
      readGatewayGovernance: () =>
        Promise.resolve({
          source: 'dbsync',
          epoch: 20,
          block_height: 1,
          slot: 1,
          updated_at: '2026-12-05T00:00:00Z',
          data: { network: 'preview' },
          next_cursor: null,
        }),
    };
    const metrics = await getProfileMetrics(source, chain as never, [
      'drep',
      'alias',
    ]);
    expect(metrics.total_delegators).toBe(2);
    expect(metrics.total_voting_power).toBe(15);
    expect(metrics.previous_epoch).toEqual({ epoch: 19, voting_power: 0 });
  });
  it('retains separate repeated and automatic delegation events and marks the latest matching target once', async () => {
    const chain = {
      getStakeAddressInfo: () =>
        Promise.resolve({ drep_id: 'drep', controlled_amount: '0' }),
    };
    const result = await loadStakeVoter('stake', source, chain as never);
    expect(result.delegationHistory.map((row) => row.tx_hash)).toEqual([
      'second',
      'automatic',
      'first',
    ]);
    expect(
      result.delegationHistory
        .filter((row) => row.is_current)
        .map((row) => row.tx_hash),
    ).toEqual(['second']);
    expect(result.total_stake).toBe(0);
  });
});
