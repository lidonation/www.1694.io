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
import { KindsOfWork1798855200000 } from '../migrations/1798855200000-KindsOfWork';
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
      KindsOfWork1798855200000,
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
      mirWithdrawal: {
        paid: '33901607403799',
        transactionCount: 1,
        firstTransactionAt: '2022-11-08T19:07:29Z',
        lastTransactionAt: '2022-11-08T19:07:29Z',
      },
    });
    expect(row.mirWithdrawal).not.toHaveProperty('transactions');
    expect(JSON.stringify(list)).not.toContain('not published');
  });

  it('lists 17 withdrawals in the four yearly cycles', async () => {
    const totals = await Promise.all(
      ['2021', '2022', '2023', '2024'].map(
        async (cycle) => (await lists.findAll({ group: slug, cycle })).total,
      ),
    );
    expect(totals).toEqual([7, 6, 2, 2]);
  });

  it('sorts by date unless asked for the amount, and both ways', async () => {
    const sorted = async (query: Record<string, string>) =>
      (await lists.findAll({ group: slug, cycle: '2021', ...query })).data.map(
        ({ mirWithdrawal }) => {
          if (!('lastTransactionAt' in mirWithdrawal))
            throw new Error('A listed withdrawal has no date');
          return mirWithdrawal;
        },
      );
    const newest = await sorted({});
    const dates = newest.map((w) => w.lastTransactionAt);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(new Set(dates).size).toBeGreaterThan(1);
    // A sort of another group has nothing to sort here, so the date stands in.
    expect(await sorted({ sort: 'conversationRate' })).toEqual(newest);
    const paid = (await sorted({ sort: 'budget', order: 'asc' })).map((w) =>
      BigInt(w.paid),
    );
    expect(paid).toEqual([...paid].sort((a, b) => (a < b ? -1 : 1)));
    expect(
      (await sorted({ sort: 'budget' })).map((w) => BigInt(w.paid)),
    ).toEqual(paid.toReversed());
  });

  it('finds every withdrawal that a transaction paid', async () => {
    const { transactions } = (await records.findOne('mir-treasury-278-round'))
      .mirWithdrawal;
    const shared = transactions.find((t) => t.alsoIn);
    const found = await lists.findAll({
      group: slug,
      cycle: '2021',
      search: shared.hash.toUpperCase(),
    });
    expect(found.data.map((row) => row.id).sort()).toEqual([
      'mir-treasury-278-round',
      'mir-treasury-278-transfer',
    ]);
    const { csv } = await lists.download({
      group: slug,
      cycle: '2021',
      search: shared.hash,
    });
    expect(csv.trim().split('\r\n')).toHaveLength(3);
  });

  it('drops the filter on governance actions, which none of them has', async () => {
    const list = await lists.findAll({
      group: slug,
      cycle: '2024',
      onchain: 'linked',
    });
    expect(list.droppedFilters).toEqual(['onchain']);
    expect(list.total).toBe(2);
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

  it('names a wallet only for the large transfers, and its transactions add up to what was paid', async () => {
    const { cycles } = await stored();
    const ids = new Set(JSON.stringify(cycles).match(/mir-\w+-\d+-\w+/g));
    expect(ids.size).toBe(22);
    for (const id of ids) {
      const record = await records.findOne(id);
      const { paid, transactions } = record.mirWithdrawal;
      const sum = transactions.reduce(
        (total, part) => total + BigInt(part.paid),
        BigInt(0),
      );
      expect(String(sum), id).toBe(paid);
      expect(JSON.stringify(record).includes('stake1'), id).toBe(
        id.endsWith('-transfer'),
      );
    }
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
      ownWork: { status: 'not-applicable' },
    });
  });

  it('has a group page with its cycles, opened on 2024 or the one asked for', async () => {
    const detail = new GroupDetailService(db);
    const { process } = await detail.read(slug);
    expect(process).toMatchObject({
      status: 'published',
      fundingModel: 'not-applicable',
      mechanism: { kind: 'genesis-keys' },
      selectedCycle: '2024',
      budgetRecords:
        '/cardano-governance-proposals?group=mir-withdrawals&cycle=2024',
      participation: null,
    });
    expect('cycles' in process && process.cycles.map((c) => c.slug)).toEqual([
      '2024',
      '2023',
      '2022',
      '2021',
      'reserves',
    ]);
    await expect(detail.read(slug, 'reserves')).resolves.toMatchObject({
      process: { selectedCycle: 'reserves' },
    });
    // An identity without a process of any kind still says so.
    await expect(detail.read('pragma')).resolves.toMatchObject({
      process: { status: 'no-process' },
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
