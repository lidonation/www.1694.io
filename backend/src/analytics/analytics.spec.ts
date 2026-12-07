import 'reflect-metadata';
import { bech32 } from 'bech32';
import { treasuryDonationSchema } from './analytics.schemas';
import { randomUUID } from 'node:crypto';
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
import type { TreasuryAnalytics } from './analytics.types';
import type { Server } from 'node:http';
import { Logger, type INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { AddTreasuryHistory1796218000000 } from '../migrations/1796218000000-AddTreasuryHistory';
import {
  ENACTED_WITHDRAWALS_SQL,
  sumEnactedWithdrawals,
} from '../miscellaneous/governance-outlook';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';

const stakeAddress = (script = false, byte = 1) =>
  bech32.encode(
    'stake',
    bech32.toWords(
      Buffer.from([script ? 0xf1 : 0xe1, ...Array<number>(28).fill(byte)]),
    ),
  );
const tip = (epoch: number, network = 'mainnet') => ({
  source: 'dbsync',
  epoch,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-02T10:06:00Z',
  data: { network },
  next_cursor: null,
});
const url = process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('Treasury analytics PostgreSQL and HTTP', () => {
  const schema = `analytics_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let runner: QueryRunner;
  let app: INestApplication;
  let service: AnalyticsService;
  const chain = {
    readGatewayGovernance: vi.fn(() => Promise.resolve(tip(615))),
  };
  const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
  const reads: { sql: string; rows: unknown }[] = [];
  const a = 'a'.repeat(64),
    b = 'b'.repeat(64),
    c = 'c'.repeat(64);
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
    await new AddTreasuryHistory1796218000000().up(runner);
    await runner.query(`CREATE TABLE drep (id int PRIMARY KEY,"deletedAt" timestamptz);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int,"stakeKey" text,drep_bech32 text,"voterId" text);
      CREATE TABLE dreps (drep_id text PRIMARY KEY,metadata jsonb);
      CREATE TABLE entities (id text PRIMARY KEY,slug text,approved_claim_count int);
      CREATE TABLE entity_details (entity_id text,field text,value jsonb);
      CREATE TABLE donation_donor_names (network text,epoch int,reference text,stake_address text,
        drep_profile_id int,entity_id text,method text,proved_at timestamptz,removed_at timestamptz);
      CREATE TABLE cardano_sync_completion (scope text PRIMARY KEY,epoch int,finished_at timestamptz);
      CREATE TABLE proposals (
      id text PRIMARY KEY, tx_hash text, cert_index int, governance_type text,
      submission_epoch int, enacted_epoch int, ratified_epoch int, dropped_epoch int,
      expired_epoch int, expiration_epoch int, facts_version int,
      withdrawal_total_lovelace bigint, governance_description jsonb, updated_at timestamptz);
      CREATE TABLE proposal_withdrawals (proposal_id text, stake_address text, amount_lovelace bigint);
      CREATE TABLE funding_groups (slug text PRIMARY KEY, record jsonb);
      CREATE TABLE funding_cycle_actions (group_slug text, cycle_slug text, action_id text, source text, read_at date);`);
    const source = {
      query: async (sql: string, params?: unknown[]) => {
        const rows: unknown = await runner.query(sql, params);
        reads.push({ sql, rows });
        return rows;
      },
    };
    const module = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: DelegationAnalyticsService, useValue: {} },
        { provide: GovernanceActionAnalyticsService, useValue: {} },
        { provide: VotingBodiesAnalyticsService, useValue: {} },
        AnalyticsService,
        { provide: DRepAnalyticsService, useValue: {} },
        { provide: getDataSourceToken(), useValue: source },
        { provide: ConfigService, useValue: config },
        { provide: BlockfrostService, useValue: chain },
      ],
    }).compile();
    service = module.get(AnalyticsService);
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetProfileMetricsCache();
  });
  beforeEach(async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    resetProfileMetricsCache();
    chain.readGatewayGovernance.mockClear();
    chain.readGatewayGovernance.mockResolvedValue(tip(615));
    config.set('CARDANO_NETWORK', 'mainnet');
    await runner.query(`TRUNCATE donation_donor_names,drep,signature,dreps,entities,entity_details,treasury_epochs, treasury_movements, treasury_history_sync,
      proposals, proposal_withdrawals, funding_groups, funding_cycle_actions,cardano_sync_completion CASCADE;
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',615,'2026-12-02T10:06:00Z');
      INSERT INTO treasury_epochs (network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,
        treasury_delta,income_fees,income_reserves,withdrawals_paid,withdrawals_unpaid,read_at)
      SELECT 'mainnet', e, 9007199254740993+e, 2000, 3, 4, 5, 6, 8, 2, 6,
        CASE WHEN e=613 THEN 100 ELSE 0 END, CASE WHEN e=613 THEN 50 ELSE 0 END, '2026-12-02T10:00:00Z'::timestamptz
      FROM generate_series(612,614) e;
      INSERT INTO treasury_history_sync VALUES ('mainnet',614,'2026-12-02T10:05:00Z');
      INSERT INTO treasury_movements VALUES
        ('mainnet',613,'donation','tx',7,repeat('d',64),'2026-12-02T10:00:00Z','[{"address":"addr1","stake_address":"stake1"},{"address":"addr2","stake_address":null}]'),
        ('mainnet',613,'proposal_deposit','deposit',9,repeat('e',64),'2026-12-02T10:00:00Z',null),
        ('mainnet',612,'pot_transfer','transfer',-4,repeat('f',64),'2026-12-02T10:00:00Z',null);
      INSERT INTO funding_groups VALUES ('intersect','{"name":"Intersect"}');
      INSERT INTO funding_cycle_actions VALUES
        ('intersect','one','${a}#0','https://example.org/record','2026-11-21'),
        ('intersect','two','${a}#0','https://example.org/record','2026-11-21');`);
    const rows = [
      ['old', c, 507, 612, null, null, null, 620, '10'],
      ['first', a, 612, 613, null, null, null, 620, '150'],
      ['second', b, 613, 614, null, null, null, 620, '20'],
      ['voting', '1'.repeat(64), 613, null, null, null, null, 614, '30'],
      ['expired', '2'.repeat(64), 612, null, null, null, 614, 613, '40'],
      ['ratified', '3'.repeat(64), 613, null, 614, null, null, 620, '50'],
      ['future', '4'.repeat(64), 616, 617, null, null, null, 620, '60'],
    ];
    for (const [
      id,
      hash,
      submission,
      enacted,
      ratified,
      dropped,
      expired,
      expiration,
      amount,
    ] of rows) {
      await runner.query(
        `INSERT INTO proposals VALUES ($1,$2,0,'treasury_withdrawals',$3,$4,$5,$6,$7,$8,1,$9,$10,'2026-12-02T10:00:00Z')`,
        [
          id,
          hash,
          submission,
          enacted,
          ratified,
          dropped,
          expired,
          expiration,
          amount,
          JSON.stringify({
            tag: 'TreasuryWithdrawals',
            contents: [[['stake', amount]], null],
          }),
        ],
      );
      await runner.query('INSERT INTO proposal_withdrawals VALUES ($1,$2,$3)', [
        id,
        'stake',
        amount,
      ]);
    }
  });
  afterAll(async () => {
    await app?.close();
    if (runner) {
      await runner.query(`DROP SCHEMA ${schema} CASCADE`);
      await runner.release();
    }
    await db?.destroy();
  });
  const get = (query = '?from=612&to=614') =>
    request(app.getHttpServer() as Server).get('/analytics/treasury' + query);

  it('540 R1/R4/R6 groups wallets in input order and explains script/unstaked/deposit cases', async () => {
    const key = stakeAddress(),
      script = stakeAddress(true);
    const addresses = [
      { address: 'first', stake_address: key },
      { address: 'script', stake_address: script },
      { address: 'second', stake_address: key },
      { address: 'enterprise-a', stake_address: null },
      { address: 'enterprise-b', stake_address: null },
    ];
    await runner.query(
      `UPDATE treasury_movements SET paying_addresses=$1 WHERE reference='tx'`,
      [JSON.stringify(addresses)],
    );
    const r = (await get().expect(200)).body as TreasuryAnalytics;
    expect(r.donations.data.rows[0]).not.toHaveProperty('donorName');
    expect(r.donations.data.rows[0].payingAddresses).toEqual(addresses);
    expect(r.donations.data.rows[0].wallets).toEqual([
      {
        address: 'first',
        additionalAddressCount: 1,
        stakeAddress: key,
        name: null,
        cannotCarryName: null,
      },
      {
        address: 'script',
        additionalAddressCount: 0,
        stakeAddress: script,
        name: null,
        cannotCarryName: 'script',
      },
      {
        address: 'enterprise-a',
        additionalAddressCount: 0,
        stakeAddress: null,
        name: null,
        cannotCarryName: 'no_stake_key',
      },
      {
        address: 'enterprise-b',
        additionalAddressCount: 0,
        stakeAddress: null,
        name: null,
        cannotCarryName: 'no_stake_key',
      },
    ]);
    expect(r.donations.data.rows[1].wallets).toEqual([]);
    for (const row of r.donations.data.rows)
      expect(treasuryDonationSchema.safeParse(row).success).toBe(true);
  });

  it('540 R2/R3/R5 serves only live current names and links, independently of the reader', async () => {
    const key = stakeAddress(),
      other = stakeAddress(false, 2);
    await runner.query(
      `UPDATE treasury_movements SET paying_addresses=$1 WHERE reference='tx'`,
      [
        JSON.stringify([
          { address: 'first', stake_address: key },
          { address: 'other', stake_address: other },
        ]),
      ],
    );
    await runner.query('INSERT INTO drep VALUES(1,NULL)');
    await runner.query(
      `INSERT INTO signature ("drepId","stakeKey",drep_bech32,"voterId") VALUES(1,$1,'drep1current','voter');`,
      [key],
    );
    await runner.query(`INSERT INTO dreps VALUES('drep1current','{"json_metadata":{"body":{"givenName":"Current DRep"}}}');
      INSERT INTO entities VALUES('ent_one','current-entity',1);
      INSERT INTO entity_details VALUES('ent_one','name','"Current entity"');`);
    const now = new Date('2026-12-05T12:00:00Z');
    // Freeze Date as well as Date.now without faking the database/network timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      await runner.query(
        `INSERT INTO donation_donor_names VALUES
        ('mainnet',613,'tx',$1,1,NULL,'signed_message','2025-12-05T12:00:00Z',NULL),
        ('mainnet',613,'tx',$2,NULL,'ent_one','signed_message_offline','2025-12-04T12:00:00Z',NULL),
        ('preview',613,'tx',$1,NULL,'ent_one','signed_message','2025-01-01',NULL),
        ('mainnet',612,'tx',$1,NULL,'ent_one','signed_message','2025-01-01',NULL),
        ('mainnet',613,'tx',$1,NULL,'ent_one','signed_message','2025-01-01',now());`,
        [key, other],
      );
      const publicResponse = await get().expect(200);
      const r = publicResponse.body as TreasuryAnalytics;
      expect(publicResponse.headers['cache-control']).toBe(
        'public, max-age=60',
      );
      expect(r.donations.data.rows[0].wallets.map((w) => w.name)).toEqual([
        {
          text: 'Current DRep',
          kind: 'drep',
          href: '/dreps/drep1current',
          method: 'signed_message',
          provedAt: '2025-12-05T12:00:00.000Z',
          lastConfirmed: false,
        },
        {
          text: 'Current entity',
          kind: 'entity',
          href: '/cardano-treasury-funded-entities/current-entity',
          method: 'signed_message_offline',
          provedAt: '2025-12-04T12:00:00.000Z',
          lastConfirmed: true,
        },
      ]);
      expect(
        (
          await get()
            .set('Cookie', 'session=reader')
            .set('Authorization', 'Bearer reader')
            .expect(200)
        ).body,
      ).toEqual(r);
      await runner.query(`UPDATE dreps SET metadata='{"json_metadata":{"body":{"givenName":{"@value":"Renamed DRep"}}}}';
        UPDATE entity_details SET value='"Renamed entity"'; UPDATE entities SET slug='renamed-entity';`);
      const updated = (await get().expect(200)).body as TreasuryAnalytics;
      expect(updated.donations.data.rows[0].wallets[0].name.text).toBe(
        'Renamed DRep',
      );
      expect(updated.donations.data.rows[0].wallets[1].name).toMatchObject({
        text: 'Renamed entity',
        href: '/cardano-treasury-funded-entities/renamed-entity',
      });
      await runner.query(
        `UPDATE donation_donor_names SET removed_at=now() WHERE network='mainnet'`,
      );
      const removed = (await get().expect(200)).body as TreasuryAnalytics;
      expect(removed.donations.data.rows[0].wallets.map((w) => w.name)).toEqual(
        [null, null],
      );
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('R1/R2/R3/R4/R5/R6 serves exact amounts, evidence, coverage and reconciled group/limit totals', async () => {
    const r = (await get().expect(200)).body as TreasuryAnalytics;
    expect(r.pots.status).toBe('complete');
    expect(r.pots.data[0].balance).toBe('9007199254741605');
    expect(r.income.data[1]).toMatchObject({
      fromFees: '2',
      fromReserves: '6',
      derived: true,
      donations: '16',
    });
    expect(r.income.data[0].potTransfers).toBe('-4');
    expect(r.donations.data.series[1].amount).toBe('16');
    expect(r.donations.data.rows[0]).toMatchObject({
      transaction: 'd'.repeat(64),
      amount: '7',
      kind: 'donation',
    });
    expect(r.donations.data.rows[0].payingAddresses).toHaveLength(2);
    expect(r.donations.data.rows[1]).toMatchObject({
      kind: 'deposit_not_returned',
      depositKind: 'proposal_deposit',
    });
    expect(r.out.data[1]).toMatchObject({
      paid: '100',
      unpaid: '50',
      enacted: { amount: '150', count: 1 },
    });
    expect(r.withdrawals.data.period).toEqual({ amount: '180', count: 3 });
    expect(r.withdrawals.data.requested).toEqual({ amount: '300', count: 6 });
    expect(r.withdrawals.data.enacted).toEqual({ amount: '180', count: 3 });
    expect(r.withdrawals.data.inVoting).toEqual({ amount: '30', count: 1 });
    expect(r.withdrawals.data.expired).toEqual({ amount: '40', count: 1 });
    expect(r.withdrawals.data.other).toEqual({ amount: '50', count: 1 });
    expect(r.netChangeLimit.data).toMatchObject({
      amount: '500000000000000',
      firstEpoch: 613,
      lastEpoch: 713,
      withdrawn: '170',
      readAt: '2026-11-21',
    });
    expect(r.byGroup.data.groups[0]).toMatchObject({
      slug: 'intersect',
      amount: '150',
      count: 1,
    });
    expect(r.byGroup.data.noGroupLinked).toEqual({ amount: '30', count: 2 });
    expect(r.byGroup.data.total).toBe(r.withdrawals.data.period.amount);
    expect(r.pots.source).toEqual({
      name: 'db-sync / treasury history',
      latestEpoch: 614,
      readAt: '2026-12-02T10:05:00.000Z',
      readAtKind: 'successful_sync',
    });
    expect(r.pots.onRecordFrom).toBe(612);
  });

  it('R3/R4 keeps the running and NCL totals independent of the selected first epoch', async () => {
    const r = (await get('?from=614&to=614').expect(200))
      .body as TreasuryAnalytics;
    expect(r.withdrawals.data.series).toEqual([
      { epoch: 614, amount: '20', count: 1, runningTotal: '180' },
    ]);
    expect(r.netChangeLimit.data.withdrawn).toBe('170');
    const rows = (await runner.query(ENACTED_WITHDRAWALS_SQL, [614])) as {
      governance_description: unknown;
    }[];
    expect(Number(r.withdrawals.data.series[0].runningTotal) / 1000000).toBe(
      sumEnactedWithdrawals(rows),
    );
  });

  it('R1/R6 clamps future ends but never fabricates history beyond the receipt', async () => {
    const r = (await get('?from=612&to=99999').expect(200))
      .body as TreasuryAnalytics;
    expect(r.period).toMatchObject({
      from: 612,
      to: 615,
      clamped: true,
      horizonSource: 'chain',
    });
    expect(r.pots.status).toBe('partial');
    expect(r.pots.data.at(-1).epoch).toBe(614);
    const defaults = (await get('').expect(200)).body as TreasuryAnalytics;
    expect(defaults.period).toMatchObject({ from: 543, to: 615 });
    await get('?from=616&to=99999').expect(400);
    const before = (await get('?from=1&to=208').expect(200))
      .body as TreasuryAnalytics;
    expect(before.pots.data).toEqual([]);
    expect(before.pots.onRecordFrom).toBe(612);
    expect(before.withdrawals.data.series).toEqual([]);
  });

  it.each([
    '?from=no',
    '?to=-1',
    '?to=1.5',
    '?to=1&to=2',
    '?from=614&to=613',
    '?to=2147483648',
  ])('R1 rejects invalid period %s', async (q) => {
    const body = (await get(q).expect(400)).body as { message: string };
    expect(body.message).toMatch(/epoch|request query/i);
  });

  it('R3 classifies an action as in voting through its final eligible epoch', async () => {
    const r = (await get('?from=612&to=613').expect(200))
      .body as TreasuryAnalytics;
    expect(r.withdrawals.data.inVoting).toEqual({ amount: '140', count: 4 });
    expect(r.withdrawals.data.expired).toEqual({ amount: '0', count: 0 });
  });

  it('R5 fails only the curated groups when their table cannot be read', async () => {
    await runner.query(
      'ALTER TABLE funding_cycle_actions RENAME TO unavailable_actions',
    );
    try {
      const r = await service.treasury({ from: 612, to: 614 });
      expect(r.byGroup.status).toBe('unavailable');
      expect(r.byGroup.data).toBeNull();
      expect(r.byGroup.source.name).toMatch(/funding/);
      expect(r.withdrawals.status).toBe('complete');
      expect(r.pots.status).toBe('complete');
    } finally {
      await runner.query(
        'ALTER TABLE unavailable_actions RENAME TO funding_cycle_actions',
      );
    }
  });

  it('R6 preserves proposal figures when treasury history is unavailable', async () => {
    await runner.query(
      'ALTER TABLE treasury_epochs RENAME TO unavailable_epochs',
    );
    try {
      const r = (await get().expect(200)).body as TreasuryAnalytics;
      expect(r.pots.status).toBe('unavailable');
      expect(r.pots.data).toBeNull();
      expect(r.income.data).toBeNull();
      expect(r.donations.data).toBeNull();
      expect(r.withdrawals.status).toBe('complete');
      expect(r.netChangeLimit.data.withdrawn).toBe('170');
    } finally {
      await runner.query(
        'ALTER TABLE unavailable_epochs RENAME TO treasury_epochs',
      );
    }
  });

  it('R3/R6 never lowers a total because recipient facts are missing', async () => {
    await runner.query(
      "DELETE FROM proposal_withdrawals WHERE proposal_id='first'",
    );
    const r = (await get().expect(200)).body as TreasuryAnalytics;
    expect(r.withdrawals.status).toBe('unavailable');
    expect(r.withdrawals.data).toBeNull();
    expect(r.netChangeLimit.data.withdrawn).toBeNull();
    expect(r.byGroup.data).toBeNull();
    expect(r.out.data[1].paid).toBe('100');
    expect(r.out.data[1].enacted).toBeNull();
  });

  it('R6 marks incomplete epochs and gaps rather than smoothing or zeroing them', async () => {
    await runner.query(
      "UPDATE treasury_epochs SET incomplete_reason='unreconciled',income_fees=NULL,income_reserves=NULL WHERE epoch=613",
    );
    let r = await service.treasury({ from: 612, to: 614 });
    expect(r.pots.status).toBe('complete');
    expect(r.income.status).toBe('partial');
    expect(r.income.data?.[1].fromFees).toBeNull();
    expect(r.donations.status).toBe('partial');
    await runner.query('DELETE FROM treasury_epochs WHERE epoch=613');
    r = await service.treasury({ from: 612, to: 614 });
    expect(r.pots.status).toBe('partial');
    expect(r.pots.data?.map((x) => x.epoch)).toEqual([612, 614]);
  });

  it('R4/R6 isolates networks and uses the stored horizon only when the chain read fails', async () => {
    chain.readGatewayGovernance.mockRejectedValue(
      new Error('secret upstream detail'),
    );
    let r = await service.treasury({ from: 612, to: 99999 });
    expect(r.chainEpoch).toBeNull();
    expect(r.period).toMatchObject({
      to: 614,
      horizonSource: 'treasury_history',
    });
    config.set('CARDANO_NETWORK', 'preview');
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    await get().expect(503);
    resetProfileMetricsCache();
    chain.readGatewayGovernance.mockResolvedValue(tip(615, 'preview'));
    r = await service.treasury({ from: 612, to: 614 });
    expect(r.pots.status).toBe('unavailable');
    expect(r.netChangeLimit.status).toBe('unavailable');
    expect(r.netChangeLimit.data).toBeNull();
  });

  it('R5 preserves reconciliation on conflicting group links', async () => {
    await runner.query(`INSERT INTO funding_groups VALUES ('other','{"name":"Other"}');
      INSERT INTO funding_cycle_actions VALUES ('other','one','${a}#0','https://example.org/other','2026-11-21')`);
    const r = await service.treasury({ from: 612, to: 614 });
    expect(r.byGroup.status).toBe('partial');
    expect(r.byGroup.data?.noGroupLinked.amount).toBe('180');
    expect(r.byGroup.data?.groups.every((g) => g.amount === '0')).toBe(true);
  });
  it('R3 sums multiple recipients above Number precision and retains dropped actions', async () => {
    await runner.query(`UPDATE proposals SET withdrawal_total_lovelace=9007199254740993 WHERE id='first';
      DELETE FROM proposal_withdrawals WHERE proposal_id='first';
      INSERT INTO proposal_withdrawals VALUES ('first','one',9007199254740990),('first','two',3);
      UPDATE proposals SET dropped_epoch=614,ratified_epoch=NULL WHERE id='ratified'`);
    const r = await service.treasury({ from: 613, to: 614 });
    expect(r.withdrawals.data?.period).toEqual({
      amount: '9007199254741013',
      count: 2,
    });
    expect(r.netChangeLimit.data?.withdrawn).toBe('9007199254741013');
    expect(r.byGroup.data?.groups[0].amount).toBe('9007199254740993');
    expect(r.withdrawals.data?.other).toEqual({ amount: '50', count: 1 });
  });

  it('R4 stops the limit sum at its last epoch even after it is no longer in force', async () => {
    chain.readGatewayGovernance.mockResolvedValue(tip(800));
    await runner.query('UPDATE cardano_sync_completion SET epoch=800');
    await runner.query(
      "UPDATE proposals SET submission_epoch=713,enacted_epoch=714 WHERE id='future'",
    );
    const r = await service.treasury({ from: 714, to: 800 });
    expect(r.withdrawals.data?.period.amount).toBe('60');
    expect(r.netChangeLimit.data).toMatchObject({
      withdrawn: '170',
      throughEpoch: 713,
      inForce: false,
    });
  });

  it('R6 preserves every independent part after a proposal table read fails', async () => {
    await runner.query(
      'ALTER TABLE proposal_withdrawals RENAME TO unavailable_withdrawals',
    );
    try {
      const r = await service.treasury({ from: 612, to: 614 });
      expect(r.withdrawals.status).toBe('unavailable');
      expect(r.withdrawals.source.name).toBe(
        'proposals / proposal_withdrawals',
      );
      expect(r.pots.status).toBe('complete');
      expect(r.donations.status).toBe('complete');
      expect(r.out.data?.[1].enacted).toBeNull();
      expect(r.netChangeLimit.data?.withdrawn).toBeNull();
    } finally {
      await runner.query(
        'ALTER TABLE unavailable_withdrawals RENAME TO proposal_withdrawals',
      );
    }
  });
  it('R6 uses completed full-sync receipts, not fresh row edits or partial backfills', async () => {
    await runner.query(`UPDATE cardano_sync_completion SET epoch=613;
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:facts-backfill',615,now());
      UPDATE proposals SET updated_at=now()`);
    let r = await service.treasury({ from: 612, to: 615 });
    expect(r.withdrawals.status).toBe('partial');
    expect(r.withdrawals.source).toMatchObject({
      latestEpoch: 613,
      readAt: '2026-12-02T10:06:00.000Z',
      readAtKind: 'successful_sync',
    });
    expect(r.withdrawals.data?.series.at(-1)?.epoch).toBe(613);
    expect(r.withdrawals.data?.enacted.amount).toBe('160');
    expect(r.netChangeLimit.data?.withdrawn).toBe('150');
    expect(r.byGroup.data?.total).toBe('160');
    expect(r.out.data?.find((e) => e.epoch === 614)?.enacted).toBeNull();
    await runner.query(
      "DELETE FROM cardano_sync_completion WHERE scope='proposals-sync:all'",
    );
    r = await service.treasury({ from: 612, to: 615 });
    expect(r.withdrawals.data).toBeNull();
    expect(r.byGroup.data).toBeNull();
    expect(r.netChangeLimit.data?.withdrawn).toBeNull();
    expect(r.pots.data).not.toBeNull();
  });

  it('R1 reads only the default 73-epoch window when the first epoch is absent', async () => {
    await runner.query(`INSERT INTO treasury_epochs (network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,
        treasury_delta,income_fees,income_reserves,withdrawals_paid,withdrawals_unpaid,read_at)
      VALUES ('mainnet',500,1,1,1,1,1,1,1,1,1,0,0,'2026-12-02T10:00:00Z');
      INSERT INTO treasury_movements VALUES
        ('mainnet',500,'donation','old',3,repeat('9',64),'2026-12-02T10:00:00Z','[]')`);
    reads.length = 0;
    const r = await service.treasury({});
    expect(r.period).toMatchObject({ from: 543, to: 615 });
    const history = reads.find((q) => q.sql.includes('treasury_epochs'))
      ?.rows as {
      epochs: { epoch: number }[];
      movements: { epoch: number }[];
    }[];
    expect(history[0].epochs.map((e) => e.epoch)).toEqual([612, 613, 614]);
    expect(history[0].movements.every((m) => m.epoch >= 543)).toBe(true);
    expect(r.pots.onRecordFrom).toBe(500);
  });

  it('R6 shares the cached chain epoch and logs source failures without exposing them', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    await runner.query(
      'ALTER TABLE funding_groups RENAME TO unavailable_groups',
    );
    try {
      await service.treasury({ from: 612, to: 614 });
      const r = (await get().expect(200)).body as TreasuryAnalytics;
      expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
        'tip',
      );
      expect(r.byGroup.reasons).toEqual(['source_read_failed']);
      expect(JSON.stringify(r)).not.toContain('unavailable_groups');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('curated funding groups / proposals failed'),
      );
    } finally {
      warn.mockRestore();
      await runner.query(
        'ALTER TABLE unavailable_groups RENAME TO funding_groups',
      );
    }
  });
});
