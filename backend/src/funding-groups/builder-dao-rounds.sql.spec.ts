import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import v3 from '../entity-registry/data/public-record-2026-12-21-v3.json';
import { readProposalEntity } from '../entity-registry/entity-attribution.reader';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { FundingDirectoryIdentity1796389800000 } from '../migrations/1796389800000-FundingDirectoryIdentity';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { BuilderDaoRounds1798435200000 } from '../migrations/1798435200000-BuilderDaoRounds';
import { cycleFigures } from './chain-vendor-contracts';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import { CycleSummaryService } from './cycle-summary.service';
import { FundingGroupsService } from './funding-groups.service';

const url = process.env.FUNDING_TEST_DATABASE_URL;

describe.skipIf(!url)('Cardano Builder DAO rounds migration', () => {
  // Migration specs share one database lock, so they wait for each other.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `builder_dao_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const migration = new BuilderDaoRounds1798435200000();
  const apply = (step: 'up' | 'down') =>
    db.transaction((tx) => migration[step](tx.queryRunner));
  const group = async () =>
    (await new FundingGroupsService(db).findAll()).find(
      (g) => g.slug === 'cardano-builder-dao',
    );
  const ties = async () =>
    (
      await db.query<{ n: number }[]>(
        `SELECT count(*)::int n FROM entity_proposals WHERE proposal_source='cardano-builder-dao'`,
      )
    )[0].n;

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
        FundingDirectoryIdentity1796389800000,
        EntityRegistry1796400000000,
        EntityProfileProvenance1796412000000,
        BudgetCloseFromGateway1796425500000,
        EntityTieRoles1797001008000,
        BudgetUpstreamStorage1797001009000,
        BudgetUpstreamVoterSync1797001010000,
        BudgetUpstreamFreeze1797001012000,
        EntityDRepLinks1798200838000,
      ],
    }).initialize();
    await db.runMigrations();
    await db.transaction((tx) => seedEntityCatalogueWith(tx, v3));
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('publishes both rounds, opens on the latest and is repeatable', async () => {
    await apply('up');
    await apply('up');
    const after = await group();
    expect(after.cycles.map((c) => [c.slug, c.hasRecords])).toEqual([
      ['round-1', true],
      ['round-2', true],
    ]);
    expect(after.defaultCycle).toBe('round-2');
  });

  it('shows what the DAO paid and returned after round 2', async () => {
    const summary = await new CycleSummaryService(
      new FundingGroupsService(db),
      {
        read: () =>
          Promise.resolve(cycleFigures(emptyTreasuryRecord(), [], [], null)),
      },
      () => Promise.resolve(undefined),
    ).read('cardano-builder-dao', 'round-2');
    expect(JSON.stringify(summary)).toContain('"amount":"355810000000"');
    expect(JSON.stringify(summary)).toContain('5682679000000');
  });

  it('attributes requests to new and existing entities', async () => {
    const of = (id: string) =>
      readProposalEntity(db, 'mainnet', ['cardano-builder-dao'], id);
    expect(await of('cbdao-r1-taptools')).toMatchObject({ slug: 'taptools' });
    expect(await of('cbdao-r2-clarity')).toMatchObject({ slug: 'clarity' });
    expect(await ties()).toBe(56);
  });

  it('rolls back the rounds and their ties, and applies again', async () => {
    await apply('down');
    expect((await group()).cycles).toEqual([]);
    expect(await ties()).toBe(0);
    await apply('up');
    expect(await ties()).toBe(56);
  });
});
