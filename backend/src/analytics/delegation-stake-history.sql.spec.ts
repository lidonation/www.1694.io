import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { ChainHistorySource } from '../voter/chain-history-source';
import { AddDelegationAnalytics1796326000000 } from '../migrations/1796326000000-AddDelegationAnalytics';
import {
  DELEGATION_STAKE_HISTORY_JOB,
  STAKE_EPOCH_SQL,
  type StakeEpochRow,
} from './delegation-stake-history';
import { DelegationStakeHistoryWorker } from './delegation-stake-history.worker';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('delegation stake history from db-sync', () => {
  const schema = `delegation_stake_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let runner: QueryRunner;
  let store: DataSource;
  let source: ChainHistorySource;
  let worker: DelegationStakeHistoryWorker;
  const run = () => worker.process({ name: DELEGATION_STAKE_HISTORY_JOB });
  const stored = () =>
    runner.query(
      `SELECT epoch_no, delegated_to_dreps::text, automatic_options::text,
        no_governance_delegation::text, total::text, read_at
      FROM delegation_stake_epochs ORDER BY epoch_no`,
    ) as Promise<{ epoch_no: number; read_at: Date }[]>;
  const tipAt = (blockNo: number) =>
    runner.query(
      `UPDATE block SET block_no=$1, time=now() AT TIME ZONE 'UTC' WHERE id=9`,
      [blockNo],
    );

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};
      CREATE TABLE meta(network_name text);
      INSERT INTO meta VALUES ('mainnet');
      CREATE TABLE block(id int PRIMARY KEY,epoch_no int,slot_no bigint,block_no bigint,time timestamp,hash bytea);
      CREATE TABLE tx(id int,block_id int,block_index int,valid_contract boolean);
      CREATE TABLE drep_hash(id int,view text);
      CREATE TABLE delegation_vote(addr_id int,drep_hash_id int,tx_id int,cert_index int);
      CREATE TABLE stake_deregistration(addr_id int,tx_id int,cert_index int);
      CREATE TABLE epoch_stake(epoch_no int,addr_id int,amount bigint);
      INSERT INTO block VALUES(1,96,960,1000,now(),decode(repeat('01',32),'hex')),
        (2,97,970,2000,now(),decode(repeat('02',32),'hex')),
        (3,98,980,3000,now(),decode(repeat('03',32),'hex')),
        (4,100,1000,5000,now(),decode(repeat('04',32),'hex')),
        (9,101,1010,5200,now() AT TIME ZONE 'UTC',decode(repeat('09',32),'hex'));
      INSERT INTO tx VALUES(1,1,0,true),(2,2,0,true),(3,2,1,false),(4,3,0,true);
      INSERT INTO drep_hash VALUES(1,'A'),(2,'drep_always_abstain'),(3,'drep_always_no_confidence');
      INSERT INTO delegation_vote VALUES(1,1,1,0),(2,2,1,1),(4,1,1,2),(1,3,2,0),(3,1,3,0);
      INSERT INTO stake_deregistration VALUES(2,2,1),(5,1,0);
      INSERT INTO epoch_stake VALUES(97,1,100),(97,2,200),(97,3,300),(98,1,110),(98,2,220),(98,3,330),(98,5,1);`);
    await new AddDelegationAnalytics1796326000000().up(runner);
    const scoped = new URL(url);
    scoped.searchParams.set('options', `-c search_path=${schema}`);
    store = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
    const config = new ConfigService({
      CARDANO_NETWORK: 'mainnet',
      VOTER_HISTORY_NETWORK: 'mainnet',
      VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
      VOTER_HISTORY_DBSYNC_URL: scoped.toString(),
      DELEGATION_STAKE_HISTORY_SYNC_ENABLED: 'true',
    });
    source = new ChainHistorySource(config);
    worker = new DelegationStakeHistoryWorker(config, source, store);
  });

  afterAll(async () => {
    await source?.onModuleDestroy();
    if (store?.isInitialized) await store.destroy();
    await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });

  it('partitions actual stake at each opening boundary and excludes voting power without stake', async () => {
    const read = async (epoch: number) =>
      ((await runner.query(STAKE_EPOCH_SQL, [epoch])) as StakeEpochRow[])[0];
    expect(await read(97)).toEqual({
      addresses: 3,
      delegated_to_dreps: '100',
      automatic_options: '200',
      no_governance_delegation: '300',
      total: '600',
    });
    // Address 2 deregistered after its abstain delegation; address 5 only deregistered.
    expect(await read(98)).toEqual({
      addresses: 4,
      delegated_to_dreps: '0',
      automatic_options: '110',
      no_governance_delegation: '551',
      total: '661',
    });
  });

  it('stores settled epochs oldest first, stops at a gap, then resumes without rewriting', async () => {
    await tipAt(5200);
    expect(await run()).toEqual({ status: 'synced', stored: 2 });
    const first = await stored();
    expect(first.map((row) => row.epoch_no)).toEqual([97, 98]);
    expect(first[0]).toMatchObject({
      delegated_to_dreps: '100',
      automatic_options: '200',
      no_governance_delegation: '300',
      total: '600',
    });
    await tipAt(7500);
    expect(await run()).toEqual({ status: 'source_gap', stored: 0 });
    await runner.query(
      'INSERT INTO epoch_stake VALUES (99,1,10),(100,1,20),(101,1,30)',
    );
    expect(await run()).toEqual({ status: 'synced', stored: 2 });
    const all = await stored();
    expect(all.map((row) => row.epoch_no)).toEqual([97, 98, 99, 100]);
    expect(all.slice(0, 2)).toEqual(first);
    expect(await run()).toEqual({ status: 'synced', stored: 0 });
    expect(await stored()).toEqual(all);
  });

  it('reports a held lock, a disabled flag and a missing source without touching stored epochs', async () => {
    const before = await stored();
    await runner.query(
      `SELECT pg_advisory_lock(hashtext('delegation-stake-history'), hashtext('mainnet'))`,
    );
    try {
      expect(await run()).toEqual({ status: 'busy', stored: 0 });
    } finally {
      await runner.query(
        `SELECT pg_advisory_unlock(hashtext('delegation-stake-history'), hashtext('mainnet'))`,
      );
    }
    const off = new ConfigService({});
    expect(
      await new DelegationStakeHistoryWorker(
        off,
        new ChainHistorySource(off),
        store,
      ).process({ name: DELEGATION_STAKE_HISTORY_JOB }),
    ).toEqual({ status: 'disabled', stored: 0 });
    const unconfigured = new ConfigService({
      DELEGATION_STAKE_HISTORY_SYNC_ENABLED: 'true',
    });
    expect(
      await new DelegationStakeHistoryWorker(
        unconfigured,
        new ChainHistorySource(unconfigured),
        store,
      ).process({ name: DELEGATION_STAKE_HISTORY_JOB }),
    ).toEqual({ status: 'source_not_configured', stored: 0 });
    await runner.query(`UPDATE meta SET network_name='preview'`);
    try {
      await expect(run()).rejects.toThrow(
        'Delegation stake history sync failed',
      );
    } finally {
      await runner.query(`UPDATE meta SET network_name='mainnet'`);
    }
    await expect(worker.process({ name: 'other' })).rejects.toThrow(
      'Unknown delegation stake history job',
    );
    expect(await stored()).toEqual(before);
  });

  it('stores at most one batch of eight epochs per run and stops at the next gap', async () => {
    await runner.query(`TRUNCATE delegation_stake_epochs;
      INSERT INTO epoch_stake SELECT e, 1, e FROM generate_series(102, 110) AS e;
      INSERT INTO block SELECT 100 + e, e, 1000 + e, 5000 + e * 10, now(), decode(lpad(to_hex(e), 64, '0'), 'hex')
        FROM generate_series(101, 112) AS e;
      UPDATE block SET epoch_no=113, slot_no=2000, block_no=20000, time=now() AT TIME ZONE 'UTC' WHERE id=9;`);
    expect(await run()).toEqual({ status: 'synced', stored: 8 });
    expect((await stored()).map((row) => row.epoch_no)).toEqual([
      97, 98, 99, 100, 101, 102, 103, 104,
    ]);
    expect(await run()).toEqual({ status: 'source_gap', stored: 6 });
    expect((await stored()).at(-1)?.epoch_no).toBe(110);
  });
});
