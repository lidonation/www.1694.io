import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { IntersectGrantRounds1797001108000 } from '../migrations/1797001108000-IntersectGrantRounds';
import { FundingGroupsService } from './funding-groups.service';
import { GrantTrackRecordReader } from './grant-track-record.reader';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const ROUNDS = [
  'civics-cip149-2025',
  'intersect-grants-2024',
  'osc-posm-2025',
  'product-research-2026',
];

describe.skipIf(!url)('intersect grant rounds migration', () => {
  const schema = `grant_rounds_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const migration = new IntersectGrantRounds1797001108000();
  const apply = (step: 'up' | 'down') =>
    db.transaction((tx) => migration[step](tx.queryRunner));

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      migrations: [
        FundingGroups1796175000000,
        CycleProposalLists1796202000000,
        BudgetCycleSnapshots1796217000000,
        BudgetCloseFromGateway1796425500000,
        BudgetUpstreamStorage1797001009000,
        BudgetUpstreamVoterSync1797001010000,
        BudgetUpstreamFreeze1797001012000,
      ],
    }).initialize();
    await db.runMigrations();
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('adds the grant rounds without taking over the default cycle, and is repeatable', async () => {
    const groups = new FundingGroupsService(db);
    const before = (await groups.findAll()).find((g) => g.slug === 'intersect');
    await apply('up');
    await apply('up');
    const after = (await groups.findAll()).find((g) => g.slug === 'intersect');
    const grantRounds = after.cycles.filter((c) => c.round === 'grant');
    expect(grantRounds.map((c) => c.slug).sort()).toEqual(ROUNDS);
    expect(grantRounds.every((c) => c.hasRecords)).toBe(true);
    expect(after.defaultCycle).toBe(before.defaultCycle);
  });

  it('serves stored rows to the track-record reader', async () => {
    const reader = new GrantTrackRecordReader(new FundingGroupsService(db));
    const record = await reader.read(['69e7a2e8afb99100720f2795']);
    expect(record?.grants).toBe(8);
    expect(record?.awarded).toEqual({
      availability: 'measured',
      value: 382_400,
    });
    expect(await reader.read(['not-linked'])).toBeNull();
  });

  it('rolls back only the grant rounds', async () => {
    await apply('down');
    const rows = await db.query<unknown[]>(
      `SELECT slug FROM funding_cycles WHERE slug = ANY($1::text[])`,
      [ROUNDS],
    );
    expect(rows).toEqual([]);
    const intersect = await db.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM funding_cycles WHERE group_slug='intersect'`,
    );
    expect(intersect[0].n).toBeGreaterThan(0);
  });
});
