import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { MAINNET_CALENDAR } from '../common/epoch-calendar';
import {
  groupContracts,
  groupInstances,
} from '../funding-groups/group-contracts';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import {
  contractFigures,
  type ContractAsset,
} from '../treasury-contracts/contract-figures';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import enactedActions from '../treasury-matches/data/enacted-withdrawals-2026-12-27.fixture.json';
import {
  readDistributionRecord,
  treasuryDistribution,
  type EnactedPayout,
} from './treasury-distribution';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const READ_AT = new Date('2026-12-27T12:00:00Z');
const READ_EPOCH = 676;
const flows = [
  'received',
  'otherIn',
  'paid',
  'sentOut',
  'depositOut',
  'returned',
] as const;
const payouts: EnactedPayout[] = enactedActions.map(({ withdrawals }) => ({
  epoch: 650,
  recipients: withdrawals,
}));

describe.skipIf(!url)('treasury contracts over time (#877, Postgres)', () => {
  const schema = `treasury_distribution_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const read = async (from = 508, to = READ_EPOCH, enacted = payouts) =>
    treasuryDistribution(
      await readDistributionRecord(db, MAINNET_CALENDAR),
      enacted,
      from,
      to,
    );
  const assetsOf = async (from?: number, to?: number) => {
    const { flows: part } = await read(from, to);
    if (!part.data) throw new Error(part.reasons.join());
    return part.data.assets;
  };
  const total = (
    points: Record<(typeof flows)[number], string>[],
    flow: (typeof flows)[number],
  ) => points.reduce((sum, point) => sum + BigInt(point[flow]), 0n);
  const newest = async () =>
    (
      await db.query<{ instance_id: string }[]>(
        'SELECT instance_id FROM treasury_contract ORDER BY instance_id LIMIT 1',
      )
    )[0].instance_id;

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(async ({ queryRunner }) => {
      await new FundingGroups1796175000000().up(queryRunner);
      await new EntityRegistry1796400000000().up(queryRunner);
      await new EntityMerges1796425500000().up(queryRunner);
    });
    await createTreasuryTables(db);
  });
  beforeEach(async () => {
    await loadTreasuryLedger(db, READ_AT);
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('adds up to the group pages and the contracts in no group, asset by asset', async () => {
    const ids = (
      await db.query<{ instance_id: string }[]>(
        'SELECT instance_id FROM treasury_contract',
      )
    ).map(({ instance_id }) => instance_id);
    const record = await readTreasuryRecord(db, [], ids);
    // The ledger is dated; how old it is today does not change its figures.
    const groups = ['intersect', 'amaru'].map((group) => ({
      total: groupContracts(record, group).total ?? [],
      ids: groupInstances(group).map(({ id }) => id),
    }));
    const grouped = new Set(groups.flatMap((group) => group.ids));
    const others = ids
      .filter((id) => !grouped.has(id))
      .map((id) => contractFigures(record, id).assets ?? []);
    expect(grouped.size + others.length).toBe(15);
    const pages: ContractAsset[] = [
      ...groups.flatMap((group) => group.total),
      ...others.flat(),
    ];
    for (const { unit, ticker, series } of await assetsOf()) {
      const own = pages.filter((asset) => asset.unit === unit);
      for (const flow of flows)
        expect(total(series, flow), `${ticker} ${flow}`).toBe(
          own.reduce((sum, asset) => sum + BigInt(asset[flow]), 0n),
        );
      expect(series.at(-1)?.held, `${ticker} held`).toBe(
        own.reduce((sum, asset) => sum + BigInt(asset.held), 0n).toString(),
      );
    }
  });

  it('keeps ada, USDM and USDCx apart, and leaves out moves between contracts', async () => {
    const assets = await assetsOf();
    expect(assets.map(({ ticker }) => ticker)).toEqual([
      'ADA',
      'USDM',
      'USDCx',
    ]);
    const [ada, usdm, usdcx] = assets.map(({ series }) =>
      Object.fromEntries(
        flows.map((flow) => [flow, total(series, flow).toString()]),
      ),
    );
    // ₳22,870,326 went from one contract to another and is in none of these.
    expect(ada).toEqual({
      received: '752077136000000',
      otherIn: '28680223611040',
      paid: '371652864729060',
      sentOut: '335627892664404',
      depositOut: '10000000',
      returned: '24099172000000',
    });
    expect(usdm).toMatchObject({ received: '0', paid: '1865572312000' });
    expect(usdcx).toMatchObject({ received: '0', paid: '13330728045735' });
  });

  it('balances in every epoch, and a later start does not change what is held', async () => {
    const whole = await assetsOf();
    for (const { series } of whole) {
      let held = 0n;
      for (const point of series) {
        held +=
          BigInt(point.received) +
          BigInt(point.otherIn) -
          BigInt(point.paid) -
          BigInt(point.sentOut) -
          BigInt(point.depositOut) -
          BigInt(point.returned);
        expect(point.held).toBe(held.toString());
      }
    }
    const late = await assetsOf(660, 670);
    late.forEach(({ series }, i) => {
      expect(series).toEqual(
        whole[i].series.filter(({ epoch }) => epoch >= 660 && epoch <= 670),
      );
      expect(series).toHaveLength(11);
    });
  });

  it('counts only what crosses the edge of a contract', async () => {
    const before = await assetsOf();
    const added = await db.query<unknown[]>(
      `INSERT INTO treasury_contract_movement(network,instance_id,tx_hash,kind,asset,amount,funding_output)
       SELECT DISTINCT ON (kind) network,instance_id,tx_hash,kind,asset,amount+1,funding_output
       FROM treasury_contract_movement WHERE kind IN ('funded','cancelled') AND asset='lovelace'
       ON CONFLICT ON CONSTRAINT treasury_contract_movement_once DO UPDATE SET amount=EXCLUDED.amount
       RETURNING kind`,
    );
    expect(added).toHaveLength(2);
    expect(await assetsOf()).toEqual(before);
  });

  it('starts at the first movement, stops at the oldest reading, and says so', async () => {
    const { flows: part } = await read(508, 680);
    expect(part).toMatchObject({
      status: 'partial',
      reasons: ['contracts_behind'],
      source: { latestEpoch: READ_EPOCH, readAt: READ_AT.toISOString() },
    });
    const { series } = part.data.assets[0];
    expect(series[0].epoch).toBe(part.onRecordFrom);
    expect(series.at(-1)?.epoch).toBe(READ_EPOCH);
    expect((await read(508, 509)).flows).toMatchObject({ status: 'complete' });
    expect((await assetsOf(508, 509))[0].series).toEqual([]);
  });

  it('gives the uncollected amount only up to the reading, never for an earlier period', async () => {
    await db.query(
      'UPDATE treasury_contract SET uncollected=5000000 WHERE instance_id=$1',
      [await newest()],
    );
    expect((await read()).flows.data?.uncollected).toBe('5000000');
    expect((await read(600, 670)).flows.data?.uncollected).toBeNull();
  });

  it('names an unavailable contract and gives no total of the rest', async () => {
    const id = await newest();
    await db.query(
      `UPDATE treasury_contract SET unbalanced_since=now(),balance_problem='x',label='Test budget' WHERE instance_id=$1`,
      [id],
    );
    const answer = await read();
    expect(answer.flows).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['contracts_unavailable'],
    });
    expect(answer.unavailable).toEqual([
      {
        instanceId: id,
        name: 'Test budget',
        reading: expect.objectContaining({ state: 'unbalanced' }),
      },
    ]);
    // Where the money went does not depend on the balance.
    expect(answer.coverage).toMatchObject({ status: 'complete' });
  });

  it('covers 93.5% of ₳804.4M, and moves with each new enacted withdrawal', async () => {
    const { coverage } = await read();
    expect(coverage).toMatchObject({
      status: 'complete',
      data: {
        throughEpoch: READ_EPOCH,
        enacted: '804427136000000',
        contracts: '752077136000000',
        wallets: '52350000000000',
        unrecognised: '0',
      },
    });
    const wallet = enactedActions
      .flatMap(({ withdrawals }) => withdrawals)
      .find(({ address }) => address.startsWith('stake1u')).address;
    const added = await read(508, READ_EPOCH, [
      ...payouts,
      { epoch: 676, recipients: [{ address: wallet, amountLovelace: '7' }] },
      { epoch: 677, recipients: [{ address: wallet, amountLovelace: '100' }] },
    ]);
    expect(added.coverage.data).toMatchObject({
      enacted: '804427136000007',
      wallets: '52350000000007',
    });
  });

  it('counts money for a script we do not know as unrecognised, not as a wallet', async () => {
    const id = await newest();
    const [{ hash }] = await db.query<{ hash: string }[]>(
      'SELECT treasury_script_hash AS hash FROM treasury_contract WHERE instance_id=$1',
      [id],
    );
    await db.query('DELETE FROM treasury_contract WHERE instance_id=$1', [id]);
    await db.query(
      `INSERT INTO treasury_contract(network,treasury_script_hash,first_action_ref)
       VALUES('mainnet',$1,$2)`,
      [hash, `${'a'.repeat(64)}#0`],
    );
    const { coverage, flows: part } = await read();
    expect(BigInt(coverage.data.unrecognised)).toBeGreaterThan(0n);
    expect(coverage.data).toMatchObject({
      enacted: '804427136000000',
      wallets: '52350000000000',
    });
    expect(part.status).toBe('complete');
  });

  it('says that tracking is off instead of covering nothing', async () => {
    await db.query('TRUNCATE treasury_contract CASCADE');
    expect(await read()).toMatchObject({
      flows: { status: 'unavailable', reasons: ['tracking_off'] },
      coverage: {
        status: 'unavailable',
        data: null,
        reasons: ['tracking_off'],
      },
      reading: { state: 'off' },
      unavailable: [],
    });
  });
});
