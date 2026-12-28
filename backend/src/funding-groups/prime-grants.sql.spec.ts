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
import { AlphaGrowthPrimeGrants1798376400000 } from '../migrations/1798376400000-AlphaGrowthPrimeGrants';
import { cycleFigures } from './chain-vendor-contracts';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import { CycleSummaryService } from './cycle-summary.service';
import catalogue from './data/catalogue-v3.json';
import { FundingGroupsService } from './funding-groups.service';
import { PRIME_GROUP_COPY, PRIME_GROUP_EVIDENCE } from './prime-group-record';

const url = process.env.FUNDING_TEST_DATABASE_URL;

describe.skipIf(!url)('AlphaGrowth PRIME grants migration', () => {
  // Migration specs share one database lock, so they wait for each other.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `prime_grants_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const migration = new AlphaGrowthPrimeGrants1798376400000();
  const apply = (step: 'up' | 'down') =>
    db.transaction((tx) => migration[step](tx.queryRunner));
  const group = async () =>
    (await new FundingGroupsService(db).findAll()).find(
      (g) => g.slug === 'alphagrowth',
    );
  const ties = async () =>
    (
      await db.query<{ n: number }[]>(
        `SELECT count(*)::int n FROM entity_proposals WHERE proposal_source='alphagrowth'`,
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

  it('publishes the grants as the default cycle, updates the copy and is repeatable', async () => {
    await apply('up');
    await apply('up');
    const after = await group();
    expect(after.cycles.map((c) => [c.slug, c.round, c.hasRecords])).toEqual([
      ['cardano-prime-grants', 'grant', true],
    ]);
    expect(after.defaultCycle).toBe('cardano-prime-grants');
    expect(after.description).toBe(PRIME_GROUP_COPY[0][2]);
    expect(after.mechanism.passed).toBe(PRIME_GROUP_COPY[2][2]);
    const published = catalogue.groups.find((g) => g.slug === 'alphagrowth');
    expect(after).toMatchObject({
      mechanism: published.mechanism,
      evidence: published.evidence,
      sources: published.sources,
    });
    expect(await ties()).toBe(26);
  });

  it('quotes the reported number of grants and dollars paid in the summary', async () => {
    const summary = await new CycleSummaryService(
      new FundingGroupsService(db),
      {
        read: () =>
          Promise.resolve(cycleFigures(emptyTreasuryRecord(), [], [], null)),
      },
      () => Promise.resolve(undefined),
    ).read('alphagrowth', 'cardano-prime-grants');
    const quoted = (metric: string) =>
      summary.bySource
        .find((row) => row.metric === metric)
        ?.reports.map((report) => report.figure.value);
    expect(quoted('awards_count')).toEqual(['25 grants to 23 teams']);
    expect(quoted('distributed_ada')).toEqual(['$1,446,167']);
  });

  it('attributes grants to new and existing entities', async () => {
    const entity = async (id: string) =>
      (await readProposalEntity(db, 'mainnet', ['alphagrowth'], id))?.slug;
    expect(await entity('cardano-prime-steer-vault-standard')).toBe(
      'steer-protocol',
    );
    expect(await entity('cardano-prime-txpipe-audits')).toBe('txpipe');
    expect(await entity('cardano-prime-wayup-equity')).toBe('anvil');
  });

  it('rolls back the round and its ties, and applies again', async () => {
    await apply('down');
    const before = await group();
    expect(before.cycles).toEqual([]);
    expect(before.description).toBe(PRIME_GROUP_COPY[0][1]);
    expect(before.evidence).toContainEqual(PRIME_GROUP_EVIDENCE[0]);
    expect(before.sources.map((s) => s.key)).not.toContain('prime_report_1');
    expect(await ties()).toBe(0);
    await apply('up');
    expect(await ties()).toBe(26);
  });
});
