import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { readTreasuryEpoch } from './treasury-source';

const url =
  process.env.QUOTA_TEST_DB_URL ?? process.env.METRICS_TEST_DATABASE_URL;

describe.skipIf(!url)('treasury db-sync accounting on PostgreSQL', () => {
  const schema = `treasury_source_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let runner: QueryRunner;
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
      CREATE TABLE block(id bigint PRIMARY KEY, epoch_no int, slot_no bigint, block_no bigint, time timestamp);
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
      INSERT INTO block SELECT n, n, n * 1000, n * 100, '2026-11-01 00:00+00'::timestamp + (n-508)*interval '1 day'
        FROM generate_series(504,513) AS n;
      INSERT INTO ada_pots SELECT id, epoch_no, slot_no, 10000, 1000, 60, 1, 0, 0, 1000 FROM block;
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
        WHERE epoch_no>=507;
      UPDATE ada_pots SET deposits_stake=9, deposits_drep=10, deposits_proposal=11 WHERE epoch_no=508;
    `);
  });

  afterAll(async () => {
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
});
