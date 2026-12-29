import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import v3 from '../entity-registry/data/public-record-2026-12-21-v3.json';
import {
  readProposalEntities,
  readProposalEntity,
} from '../entity-registry/entity-attribution.reader';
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
import { AmaruAgreements1798441200000 } from '../migrations/1798441200000-AmaruAgreements';
import { AmaruEntityLogos1798444800000 } from '../migrations/1798444800000-AmaruEntityLogos';
import { cycleFigures } from './chain-vendor-contracts';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import { CycleSummaryService } from './cycle-summary.service';
import { FundingGroupsService } from './funding-groups.service';

const url = process.env.FUNDING_TEST_DATABASE_URL;

describe.skipIf(!url)('Amaru agreements migration', () => {
  // Migration specs share one database lock, so they wait for each other.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `amaru_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const migration = new AmaruAgreements1798441200000();
  const apply = (step: 'up' | 'down') =>
    db.transaction((tx) => migration[step](tx.queryRunner));
  const group = async () =>
    (await new FundingGroupsService(db).findAll()).find(
      (g) => g.slug === 'amaru',
    );
  const ties = async () =>
    (
      await db.query<{ n: number }[]>(
        `SELECT count(*)::int n FROM entity_proposals WHERE proposal_source='amaru'`,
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

  it('publishes both cycles, opens on the latest and is repeatable', async () => {
    await apply('up');
    await apply('up');
    const after = await group();
    expect(after.cycles.map((c) => [c.slug, c.hasRecords])).toEqual([
      ['amaru-treasury-withdrawal-2025', true],
      ['amaru-treasury-withdrawal-2026', true],
    ]);
    expect(after.defaultCycle).toBe('amaru-treasury-withdrawal-2026');
  });

  it('keeps the cycle figures those of the withdrawal, not of its agreements', async () => {
    const summary = await new CycleSummaryService(
      new FundingGroupsService(db),
      {
        read: () =>
          Promise.resolve(cycleFigures(emptyTreasuryRecord(), [], [], null)),
      },
      () => Promise.resolve(undefined),
    ).read('amaru', 'amaru-treasury-withdrawal-2026');
    expect(summary).toMatchObject({
      kind: 'closed-per-proposal',
      cards: {
        awardedAndDistributed: { awarded: { value: '10142000000000' } },
      },
    });
  });

  it('attributes agreements to new and existing entities', async () => {
    const of = (id: string) => readProposalEntity(db, 'mainnet', ['amaru'], id);
    expect(await of('amaru-2026-networking-rksw-h1')).toMatchObject({
      slug: 'rksw',
    });
    expect(await of('amaru-2026-core-development-sundae')).toMatchObject({
      slug: 'sundaeswap-labs',
    });
    expect(await of('amaru-2026-antithesis-legal')).toBeNull();
    expect(await ties()).toBe(22);
  });

  it('reads the entities of a page of agreements at once, leaving out a shared one', async () => {
    const ids = [
      'amaru-2026-security-research',
      'amaru-2026-networking-rksw-h1',
      'amaru-2026-antithesis-legal',
    ];
    const read = (network: string) =>
      readProposalEntities(db, network, ['amaru'], ids);
    const slugs = async () =>
      [...(await read('mainnet'))].map(([id, entity]) => [id, entity.slug]);
    expect(Object.fromEntries(await slugs())).toEqual({
      [ids[0]]: 'cyber-castellum',
      [ids[1]]: 'rksw',
    });
    expect((await read('preview')).size).toBe(0);
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
      VALUES('ent_amaru','mainnet','amaru',$1,'lido_nation','2026-12-29','Fixture')`,
      [ids[0]],
    );
    expect(await slugs()).toEqual([[ids[1], 'rksw']]);
    await db.query(
      `DELETE FROM entity_proposals WHERE entity_id='ent_amaru' AND proposal_id=$1`,
      [ids[0]],
    );
  });

  it('adds the approved logos and keeps a logo that is already published', async () => {
    const logos = () =>
      db.query<{ entity_id: string; light: string }[]>(
        `SELECT entity_id,value->>'light' light FROM entity_details
        WHERE field='logo' AND entity_id=ANY($1) ORDER BY entity_id`,
        [['ent_antithesis', 'ent_cyber_castellum', 'ent_open_the_lead']],
      );
    const add = () =>
      db.transaction((tx) =>
        new AmaruEntityLogos1798444800000().up(tx.queryRunner),
      );
    expect(await logos()).toEqual([]);
    await add();
    expect((await logos()).map((l) => l.light)).toEqual([
      '/images/funding-groups/antithesis-0.png',
      '/images/funding-groups/cyber-castellum-0.png',
      '/images/funding-groups/open-the-lead-0.png',
    ]);
    await db.query(
      `UPDATE entity_details SET value=jsonb_set(value,'{light}','"/own.png"')
      WHERE field='logo' AND entity_id='ent_antithesis'`,
    );
    await add();
    expect((await logos())[0].light).toBe('/own.png');
  });

  it('rolls back the cycles and their ties, and applies again', async () => {
    await apply('down');
    expect((await group()).cycles).toEqual([]);
    expect(await ties()).toBe(0);
    await apply('up');
    expect(await ties()).toBe(22);
  });
});
