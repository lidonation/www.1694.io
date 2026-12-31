import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CycleProposalsService } from '../actions-proposals/cycle-proposals.service';
import { ProposalRecordService } from '../actions-proposals/proposal-record.service';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { MirWithdrawals1798711200000 } from '../migrations/1798711200000-MirWithdrawals';
import { TreasuryPaymentLabels1798707600000 } from '../migrations/1798707600000-TreasuryPaymentLabels';
import { SiteLinks } from '../public-api/entity-readers';
import { PublicFundingGroupsController } from '../public-api/funding-groups.controller';
import labels from '../treasury-matches/data/early-treasury-purposes-2026-12-31.json';
import { loadPaymentLabels } from '../treasury-matches/payment-labels.loader';
import { CycleMandateService } from './cycle-mandate.service';
import { CycleSummaryService } from './cycle-summary.service';
import { FundingDirectoryService } from './funding-directory.service';
import { FundingGroupsService } from './funding-groups.service';
import { GroupDetailService } from './group-detail.service';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const slug = 'mir-withdrawals';

describe.skipIf(!url)('MIR withdrawals migration (#935)', () => {
  // Migration specs share one database lock, so they wait for each other.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `mir_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    schema,
    extra: { options: `-c search_path=${schema}` },
    migrations: [
      FundingGroups1796175000000,
      CycleProposalLists1796202000000,
      BudgetCycleSnapshots1796217000000,
      FundingDirectoryIdentity1796389800000,
      EntityRegistry1796400000000,
      EntityProfileProvenance1796412000000,
      BudgetCloseFromGateway1796425500000,
      EntityMerges1796425500000,
      EntityTieRoles1797001008000,
      BudgetUpstreamStorage1797001009000,
      BudgetUpstreamVoterSync1797001010000,
      BudgetUpstreamFreeze1797001012000,
      TreasuryPaymentLabels1798707600000,
    ],
  });
  const migration = new MirWithdrawals1798711200000();
  const apply = (step: 'up' | 'down') =>
    db.transaction((tx) => migration[step](tx.queryRunner));
  const stored = async () => ({
    groups: await db.query<{ slug: string }[]>(
      'SELECT * FROM funding_groups ORDER BY slug',
    ),
    cycles: await db.query<unknown[]>(
      'SELECT * FROM funding_cycles ORDER BY group_slug,slug',
    ),
  });
  const groups = new FundingGroupsService(db);
  const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
  const mandates = new CycleMandateService({} as never);
  const lists = new CycleProposalsService(
    groups,
    undefined,
    undefined,
    undefined,
    undefined,
    db,
    config,
  );
  const records = new ProposalRecordService(
    db,
    groups,
    {} as never,
    mandates,
    config,
  );
  const summaries = new CycleSummaryService(
    groups,
    { read: () => Promise.reject(new Error('No contract holds this money')) },
    () => Promise.resolve(undefined),
  );
  let before: Awaited<ReturnType<typeof stored>>;

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.runMigrations();
    before = await stored();
    await apply('up');
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    if (admin.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('adds one group, opens on 2024 and changes no other', async () => {
    const after = await stored();
    expect(after.groups.filter((g) => g.slug !== slug)).toEqual(before.groups);
    const group = (await groups.findAll()).find((g) => g.slug === slug);
    expect(group.cycles.map((c) => [c.slug, c.round])).toEqual(
      ['reserves', '2021', '2022', '2023', '2024'].map((c) => [c, 'record']),
    );
    expect(group.defaultCycle).toBe('2024');
  });

  it('runs twice without change, rolls back and applies again', async () => {
    const first = await stored();
    await apply('up');
    expect(await stored()).toEqual(first);
    await apply('down');
    expect(await stored()).toEqual(before);
    // The guard is the old one again: no group without a process may have a mechanism.
    await expect(
      db.query(
        `UPDATE funding_groups SET record=jsonb_set(record,'{mechanism}','{"kind":"genesis-keys"}') WHERE slug='pragma'`,
      ),
    ).rejects.toThrow('No-process group');
    await apply('up');
    expect(await stored()).toEqual(first);
  });

  it('still refuses cycles for a group without a process', async () => {
    await expect(
      db.query(
        `UPDATE funding_groups SET record=jsonb_set(record,'{mechanism}','null') WHERE slug=$1`,
        [slug],
      ),
    ).rejects.toThrow('No-process group');
  });

  it('lists the withdrawals with their amounts, and without transactions or a vote', async () => {
    const list = await lists.findAll({ group: slug, cycle: '2022' });
    expect(list.total).toBe(6);
    expect(list.cardContext.mechanism).toBe('genesis-keys');
    const row = list.data.find((r) => r.id === 'mir-treasury-374-transfer');
    expect(row).toMatchObject({
      title: 'Transfer, epoch 374',
      requested: { availability: 'not applicable' },
      poll: null,
      vendor: null,
      paymentLabel: null,
      filters: { pot: ['treasury'], purpose: ['not-confirmed'] },
      mirWithdrawal: { paid: '33901607403799', transactionCount: 1 },
    });
    expect(row.mirWithdrawal).not.toHaveProperty('transactions');
    expect(JSON.stringify(list)).not.toContain('not published');
  });

  it('exports what each withdrawal paid, from which pot, and marks the test', async () => {
    const cellsOf = async (cycle: string, id: string) => {
      const { csv } = await lists.download({ group: slug, cycle });
      expect(csv).not.toMatch(/stake1|not published/);
      const [header, ...lines] = csv
        .trim()
        .split('\r\n')
        .map((line) => line.slice(1, -1).split('","'));
      const line = lines.find((cells) => cells[header.indexOf('id')] === id);
      return Object.fromEntries(header.map((key, i) => [key, line[i]]));
    };
    await expect(
      cellsOf('2022', 'mir-treasury-374-transfer'),
    ).resolves.toMatchObject({
      paid: 'not applicable',
      withdrawal_pot: 'treasury',
      withdrawal_epoch: '374',
      withdrawal_test: 'false',
      withdrawal_paid_lovelace: '33901607403799',
    });
    await expect(
      cellsOf('reserves', 'mir-reserves-297-round'),
    ).resolves.toMatchObject({
      withdrawal_pot: 'reserves',
      withdrawal_test: 'true',
    });
  });

  it('gives a withdrawal its own record, with every transaction', async () => {
    const record = await records.findOne('mir-treasury-298-round');
    expect(record).toMatchObject({
      title: 'Small payments, epoch 298',
      vendor: null,
      poll: null,
      requested: { availability: 'not applicable' },
      lumpSumAction: null,
      cycle: { slug: '2021', state: 'closed' },
      group: { mechanism: { kind: 'genesis-keys' } },
    });
    expect(record.mirWithdrawal.transactions).toHaveLength(158);
    expect(record.mirWithdrawal.signedBy[0].holder).toBeNull();
    expect(record.sources.map(({ name }) => name)).toContain(
      'Koios public API',
    );
  });

  it('sums each cycle for one pot, without the test payment', async () => {
    await expect(summaries.read(slug, '2024')).resolves.toMatchObject({
      kind: 'historical-record',
      cards: {
        pot: 'treasury',
        paid: { value: '154280000000000' },
        withdrawals: { value: 2 },
      },
    });
    await expect(summaries.read(slug, 'reserves')).resolves.toMatchObject({
      cards: {
        pot: 'reserves',
        paid: { value: '913000590686688' },
        withdrawals: { value: 4 },
      },
    });
  });

  it('is in the directory as a historical record without a site or a funding role', async () => {
    const { entries } = await new FundingDirectoryService(
      groups,
      summaries,
    ).read({ q: 'move instantaneous' });
    expect(entries).toMatchObject([
      {
        slug,
        kindLabel: 'Historical record',
        fundingSummary: { state: 'not-applicable' },
      },
    ]);
    await expect(new GroupDetailService(db).read(slug)).resolves.toMatchObject({
      identity: { variant: 'standalone', officialSite: null },
      process: { status: 'no-process' },
      ownWork: { status: 'not-applicable' },
    });
  });

  it('keeps the promised form of the public API', async () => {
    const { data } = await new PublicFundingGroupsController(
      db,
      new SiteLinks(config),
    ).read({ group: slug } as never);
    expect(data).toMatchObject({
      website: '',
      process: { title: 'Approved by genesis keys, no governance vote' },
    });
    expect(data.cycles).toHaveLength(5);
  });

  it('shows a purpose once somebody has checked it, and never before', async () => {
    const id = 'mir-treasury-374-transfer';
    const entry = labels.entries.find((e) => e.id === id);
    expect((await records.findOne(id)).paymentLabel).toBeNull();
    await loadPaymentLabels(db, 'checked-2026-12-31', {
      network: labels.network,
      readAt: labels.readAt,
      entries: [{ ...entry, checkedBy: 'A Reviewer', checkedAt: '2026-12-31' }],
    });
    await expect(records.findOne(id)).resolves.toMatchObject({
      title: entry.purpose,
      paymentLabel: {
        purpose: entry.purpose,
        sources: entry.sources,
        reviewer: 'A Reviewer',
      },
    });
    const found = await lists.findAll({
      group: slug,
      cycle: '2022',
      purpose: 'project-catalyst',
    });
    expect(found.data.map((row) => [row.id, row.title])).toEqual([
      [id, entry.purpose],
    ]);
  });
});
