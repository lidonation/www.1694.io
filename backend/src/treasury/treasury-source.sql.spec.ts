import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { ChainHistorySource } from '../voter/chain-history-source';
import { AddTreasuryHistory1796218000000 } from '../migrations/1796218000000-AddTreasuryHistory';
import { TREASURY_HISTORY_JOB } from './treasury-history.types';
import { TreasuryHistoryWorker } from './treasury-history.worker';
import { readTreasuryEpoch } from './treasury-source';

const url =
  process.env.QUOTA_TEST_DB_URL ?? process.env.METRICS_TEST_DATABASE_URL;

describe.skipIf(!url)('treasury db-sync accounting on PostgreSQL', () => {
  const schema = `treasury_source_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let runner: QueryRunner;
  let store: DataSource;
  let config: ConfigService;
  let source: ChainHistorySource;
  const read = (epoch: number) =>
    readTreasuryEpoch(
      (sql, params) => runner.query(sql, params),
      'mainnet',
      epoch,
    );

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};
      CREATE TABLE block(id bigint PRIMARY KEY, epoch_no int, slot_no bigint, block_no bigint, time timestamp, hash bytea);
      CREATE TABLE meta(network_name text);
      INSERT INTO meta VALUES ('mainnet');
      CREATE TABLE ada_pots(block_id bigint, epoch_no int, slot_no bigint, treasury bigint, reserves bigint,
        fees bigint, deposits_stake bigint, deposits_drep bigint, deposits_proposal bigint, rewards bigint);
      CREATE TABLE epoch_param(epoch_no int, protocol_major int, monetary_expand_rate float8,
        treasury_growth_rate float8, decentralisation float8);
      CREATE TABLE tx(id bigint PRIMARY KEY, block_id bigint, block_index int, hash bytea,
        valid_contract boolean, treasury_donation bigint);
      CREATE TABLE stake_address(id bigint PRIMARY KEY, view text);
      CREATE TABLE stake_registration(addr_id bigint, tx_id bigint, cert_index int);
      CREATE TABLE stake_deregistration(LIKE stake_registration);
      CREATE TABLE tx_in(tx_in_id bigint, tx_out_id bigint, tx_out_index int);
      CREATE TABLE tx_out(tx_id bigint, "index" int, address text, stake_address_id bigint);
      CREATE TABLE pot_transfer(tx_id bigint, cert_index int, treasury bigint);
      CREATE TABLE gov_action_proposal(id bigint PRIMARY KEY, tx_id bigint, "index" int, deposit bigint,
        return_address bigint, enacted_epoch int, dropped_epoch int);
      CREATE TABLE treasury_withdrawal(gov_action_proposal_id bigint, stake_address_id bigint, amount bigint);
      CREATE TABLE withdrawal(tx_id bigint, amount bigint);
      CREATE TABLE reward_rest(addr_id bigint, spendable_epoch int, type text, amount bigint);
      CREATE TABLE pool_retire(hash_id bigint, announced_tx_id bigint, cert_index int, retiring_epoch int);
      CREATE TABLE pool_update(hash_id bigint, registered_tx_id bigint, cert_index int, reward_addr_id bigint, deposit bigint);
      CREATE TABLE pool_hash(id bigint PRIMARY KEY, view text);
      CREATE TABLE reward(addr_id bigint, pool_id bigint, spendable_epoch int, type text, amount bigint);
      INSERT INTO block SELECT n, n, n * 1000, n * 100, '2026-11-01 00:00+00'::timestamp + (n-508)*interval '1 day',
        decode(lpad(to_hex(n),64,'0'),'hex') FROM generate_series(504,514) AS n;
      INSERT INTO ada_pots SELECT id, epoch_no, slot_no, 10000, 1000, 60, 1, 0, 0, 1000 FROM block;
      INSERT INTO block VALUES (1000, 514, 514999, 53460, now() AT TIME ZONE 'UTC', decode(repeat('ab',32),'hex'));
      INSERT INTO epoch_param SELECT n, CASE WHEN n>=507 THEN 9 ELSE 8 END, .04, .2, .8 FROM generate_series(504,513) AS n;
      INSERT INTO stake_address VALUES (1, 'stake_one'), (2, 'stake_two'), (3, 'stake_unregistered'), (4, 'stake_deregistered');
      INSERT INTO tx SELECT n, block_id, n, decode(lpad(to_hex(n),64,'0'),'hex'), n <> 4, donation
        FROM (VALUES (1,505,0),(2,506,0),(3,507,100),(4,507,999),(5,507,0),(6,508,0),(7,509,0),
        (8,509,0),(9,509,0),(10,510,0),(11,511,9),(12,506,0)) AS fixture(n,block_id,donation);
      INSERT INTO tx_out VALUES (1, 0, 'addr_one', 1), (1, 1, 'addr_two', NULL), (1, 2, 'addr_one', 1);
      INSERT INTO tx_in VALUES (3, 1, 0), (3, 1, 1), (3, 1, 2), (11, 1, 27);
      INSERT INTO stake_registration VALUES (1, 1, 0), (4, 1, 1), (3, 10, 0);
      INSERT INTO stake_deregistration VALUES (4, 6, 1);
      INSERT INTO pot_transfer VALUES (12, 0, -8), (12, 1, 20);
      INSERT INTO reward_rest VALUES (1, 507, 'treasury', 2), (1, 509, 'proposal_refund', 20), (3, 510, 'treasury', 37);
      INSERT INTO gov_action_proposal VALUES (1,5,0,20,4,NULL,509), (2,5,1,20,1,NULL,509),
        (3,6,0,3,3,510,NULL);
      INSERT INTO treasury_withdrawal VALUES (3,1,7),(3,3,37);
      INSERT INTO withdrawal VALUES (10,5),(4,999);
      INSERT INTO pool_hash VALUES (1,'pool_forfeit'), (2,'pool_returned'), (3,'pool_cancelled'), (4,'pool_rescheduled');
      INSERT INTO pool_update VALUES (1,1,2,1,10),(1,2,3,4,NULL),(2,1,3,1,10),(3,1,4,4,10),
        (3,8,1,4,NULL),(4,1,5,4,10);
      INSERT INTO pool_retire VALUES (1,7,2,510),(2,7,3,510),(3,7,4,510),(4,7,5,510),(4,9,0,513);
      INSERT INTO reward VALUES (1,2,510,'refund',10);
      UPDATE ada_pots SET treasury=CASE epoch_no
        WHEN 507 THEN 10030 WHEN 508 THEN 10160 WHEN 509 THEN 10210
        WHEN 510 THEN 10246 WHEN 511 THEN 10276 WHEN 512 THEN 10315 ELSE 10365 END,
        rewards=CASE epoch_no WHEN 507 THEN 1030 WHEN 508 THEN 1060 WHEN 509 THEN 1110
          WHEN 510 THEN 1157 WHEN 511 THEN 1182 WHEN 512 THEN 1212 ELSE 1242 END
        WHERE epoch_no BETWEEN 507 AND 513;
      UPDATE ada_pots SET deposits_stake=9, deposits_drep=10, deposits_proposal=11 WHERE epoch_no=508;
    `);
    await new AddTreasuryHistory1796218000000().up(runner);
    const scoped = new URL(url);
    scoped.searchParams.set('options', `-c search_path=${schema}`);
    store = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
    config = new ConfigService({
      CARDANO_NETWORK: 'mainnet',
      VOTER_HISTORY_NETWORK: 'mainnet',
      VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
      VOTER_HISTORY_DBSYNC_URL: scoped.toString(),
      TREASURY_HISTORY_SYNC_ENABLED: 'true',
    });
    source = new ChainHistorySource(config);
  });

  afterAll(async () => {
    await source?.onModuleDestroy();
    if (store?.isInitialized) await store.destroy();
    await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });

  it('records one valid donation per transaction with all distinct input addresses and exact pots', async () => {
    const epoch = await read(507);
    expect(epoch).toMatchObject({
      epoch: 507,
      treasury: '10160',
      reserves: '1000',
      fees: '60',
      deposits_stake: '9',
      deposits_drep: '10',
      deposits_proposal: '11',
      treasury_delta: '130',
      income_fees: '18',
      income_reserves: '12',
      incomplete_reason: null,
    });
    expect(epoch?.movements).toEqual([
      {
        kind: 'donation',
        reference: '3'.padStart(64, '0'),
        tx_hash: '3'.padStart(64, '0'),
        occurred_at: '2026-10-31T00:00:00.000Z',
        amount: '100',
        paying_addresses: [
          { address: 'addr_one', stake_address: 'stake_one' },
          { address: 'addr_two', stake_address: null },
        ],
      },
    ]);
  });

  it('reads paying addresses on db-sync deployments with a separate address table', async () => {
    const original = await read(507);
    await runner.startTransaction();
    try {
      await runner.query(`CREATE TABLE address(id bigint PRIMARY KEY, address text);
        INSERT INTO address VALUES (1, 'addr_one'), (2, 'addr_two');
        ALTER TABLE tx_out ADD COLUMN address_id bigint;
        UPDATE tx_out o SET address_id = a.id FROM address a WHERE o.address = a.address;
        ALTER TABLE tx_out DROP COLUMN address`);
      expect(await read(507)).toEqual(original);
    } finally {
      await runner.rollbackTransaction();
    }
  });

  it('links only forfeited proposal/pool deposits and counts only paid withdrawals', async () => {
    const proposal = await read(508);
    expect(proposal).toMatchObject({
      treasury_delta: '50',
      income_fees: '18',
      income_reserves: '12',
      incomplete_reason: null,
      movements: [
        {
          kind: 'proposal_deposit',
          reference: `${'5'.padStart(64, '0')}#0`,
          amount: '20',
        },
      ],
    });
    const pool = await read(509);
    expect(pool).toMatchObject({
      treasury_delta: '36',
      income_fees: '18',
      income_reserves: '12',
      withdrawals_paid: '7',
      withdrawals_unpaid: '37',
      incomplete_reason: null,
    });
    expect(
      pool?.movements.map(({ kind, reference, amount }) => ({
        kind,
        reference,
        amount,
      })),
    ).toEqual([
      { kind: 'pool_deposit', reference: 'pool_forfeit', amount: '10' },
      {
        kind: 'proposal_deposit',
        reference: `${'6'.padStart(64, '0')}#0`,
        amount: '3',
      },
    ]);
  });

  it('does not turn a missing refund for a registered recipient into a donation', async () => {
    await runner.startTransaction();
    try {
      await runner.query(`DELETE FROM reward WHERE pool_id=2`);
      const epoch = await read(509);
      expect(epoch).toMatchObject({
        incomplete_reason: 'unverified_deposit',
        income_fees: null,
      });
      expect(epoch?.movements).not.toContainEqual(
        expect.objectContaining({ reference: 'pool_returned' }),
      );
    } finally {
      await runner.rollbackTransaction();
    }
  });

  it('retains signed pre-Conway transfers separately from donations and stores a no-movement epoch', async () => {
    expect(await read(506)).toMatchObject({
      treasury_delta: '30',
      legacy_treasury_rewards: '2',
      income_fees: '12',
      income_reserves: '8',
      incomplete_reason: null,
      movements: [
        { kind: 'pot_transfer', amount: '-8' },
        { kind: 'pot_transfer', amount: '20' },
      ],
    });
    expect(await read(510)).toMatchObject({
      treasury_delta: '30',
      income_fees: '18',
      income_reserves: '12',
      withdrawals_paid: '0',
      withdrawals_unpaid: '0',
      incomplete_reason: null,
      movements: [],
    });
  });

  it('uses block production to scale the reserve share without changing total income', async () => {
    await runner.startTransaction();
    try {
      await runner.query(
        'UPDATE epoch_param SET decentralisation=0 WHERE epoch_no=509',
      );
      expect(await read(510)).toMatchObject({
        income_fees: '30',
        income_reserves: '0',
        incomplete_reason: null,
      });
    } finally {
      await runner.rollbackTransaction();
    }
  });

  it('does not infer income from missing inputs or a balance delta that disagrees with the other pots', async () => {
    expect(await read(511)).toMatchObject({
      treasury_delta: '39',
      income_fees: null,
      income_reserves: null,
      incomplete_reason: 'missing_inputs',
      movements: [{ kind: 'donation', amount: '9', paying_addresses: [] }],
    });
    expect(await read(512)).toMatchObject({
      treasury_delta: '50',
      income_fees: null,
      income_reserves: null,
      incomplete_reason: 'unreconciled',
    });
  });

  it('backs up a bounded section from the first epoch, checkpoints incomplete rows, and does not rewrite them', async () => {
    const worker = new TreasuryHistoryWorker(config, source, store);
    const process = () => worker.process({ name: TREASURY_HISTORY_JOB });
    expect(await process()).toMatchObject({ status: 'synced', stored: 8 });
    expect(
      await runner.query(
        'SELECT min(epoch) AS first, max(epoch) AS last FROM treasury_epochs',
      ),
    ).toEqual([{ first: 504, last: 511 }]);
    expect(await process()).toMatchObject({ status: 'synced', stored: 1 });
    const checkpoint = () =>
      runner.query(
        `SELECT latest_epoch, read_at FROM treasury_history_sync WHERE network='mainnet'`,
      ) as Promise<{ latest_epoch: number; read_at: Date }[]>;
    const newest = await checkpoint();
    expect(newest.map((row) => row.latest_epoch)).toEqual([512]);
    expect(newest[0].read_at).toBeInstanceOf(Date);
    expect(
      await runner.query(`SELECT epoch, complete, income_derived, incomplete_reason FROM treasury_epochs
      WHERE epoch IN (507,511,512) ORDER BY epoch`),
    ).toEqual([
      {
        epoch: 507,
        complete: true,
        income_derived: true,
        incomplete_reason: null,
      },
      {
        epoch: 511,
        complete: false,
        income_derived: false,
        incomplete_reason: 'missing_inputs',
      },
      {
        epoch: 512,
        complete: false,
        income_derived: false,
        incomplete_reason: 'unreconciled',
      },
    ]);
    const donations = () =>
      runner.query(
        `SELECT * FROM treasury_movements WHERE epoch=507`,
      ) as Promise<unknown[]>;
    const storedDonations = await donations();
    expect(storedDonations).toMatchObject([
      { amount: '100', kind: 'donation' },
    ]);
    const rows = (await runner.query(
      'SELECT epoch, read_at FROM treasury_epochs ORDER BY epoch',
    )) as unknown[];
    expect(await process()).toMatchObject({ status: 'synced', stored: 0 });
    expect(
      await runner.query(
        'SELECT epoch, read_at FROM treasury_epochs ORDER BY epoch',
      ),
    ).toEqual(rows);
    expect(await donations()).toEqual(storedDonations);
    const beforeFailure = await checkpoint();
    await runner.query(`UPDATE meta SET network_name='preview'`);
    try {
      await expect(process()).rejects.toThrow('Treasury history sync failed');
      expect(await checkpoint()).toEqual(beforeFailure);
    } finally {
      await runner.query(`UPDATE meta SET network_name='mainnet'`);
    }
  });

  it('does not advance past an epoch whose movements fail to persist', async () => {
    await runner.query(`TRUNCATE treasury_history_sync, treasury_movements, treasury_epochs;
      ALTER TABLE treasury_movements ADD CONSTRAINT reject_donation_fixture CHECK (kind <> 'donation')`);
    try {
      const worker = new TreasuryHistoryWorker(config, source, store);
      await expect(
        worker.process({ name: TREASURY_HISTORY_JOB }),
      ).rejects.toThrow('Treasury history sync failed');
      expect(
        await runner.query('SELECT max(epoch) AS last FROM treasury_epochs'),
      ).toEqual([{ last: 506 }]);
      expect(
        await runner.query('SELECT latest_epoch FROM treasury_history_sync'),
      ).toEqual([{ latest_epoch: 506 }]);
      expect(
        await runner.query('SELECT * FROM treasury_movements WHERE epoch=507'),
      ).toEqual([]);
    } finally {
      await runner.query(
        `ALTER TABLE treasury_movements DROP CONSTRAINT reject_donation_fixture`,
      );
    }
  });

  it('stops at a missing closing snapshot instead of skipping that epoch', async () => {
    await runner.query(`TRUNCATE treasury_history_sync, treasury_movements, treasury_epochs;
      CREATE TABLE held_pots AS SELECT * FROM ada_pots WHERE epoch_no = 509;
      DELETE FROM ada_pots WHERE epoch_no = 509`);
    try {
      const worker = new TreasuryHistoryWorker(config, source, store);
      expect(
        await worker.process({ name: TREASURY_HISTORY_JOB }),
      ).toMatchObject({ status: 'source_gap', stored: 4 });
      expect(
        await runner.query('SELECT latest_epoch FROM treasury_history_sync'),
      ).toEqual([{ latest_epoch: 507 }]);
      expect(
        await runner.query(
          'SELECT count(*)::int AS n FROM treasury_epochs WHERE epoch > 507',
        ),
      ).toEqual([{ n: 0 }]);
    } finally {
      await runner.query(
        `INSERT INTO ada_pots SELECT * FROM held_pots; DROP TABLE held_pots`,
      );
    }
  });

  it('skips a missing db-sync without connecting or saving zeroes', async () => {
    await runner.query(
      'TRUNCATE treasury_history_sync, treasury_movements, treasury_epochs',
    );
    const empty = new ConfigService({
      TREASURY_HISTORY_SYNC_ENABLED: 'true',
      VOTER_HISTORY_DBSYNC_URL: '',
    });
    const worker = new TreasuryHistoryWorker(
      empty,
      new ChainHistorySource(empty),
      store,
    );
    expect(await worker.process({ name: TREASURY_HISTORY_JOB })).toEqual({
      status: 'source_not_configured',
      stored: 0,
    });
    expect(await runner.query('SELECT * FROM treasury_epochs')).toEqual([]);
    expect(await runner.query('SELECT * FROM treasury_history_sync')).toEqual(
      [],
    );
  });
});
