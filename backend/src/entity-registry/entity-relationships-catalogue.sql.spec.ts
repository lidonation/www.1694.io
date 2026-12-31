import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { EntityCatalogueV31797001111000 } from '../migrations/1797001111000-EntityCatalogueV3';
import { EntityRelationships1798711200000 } from '../migrations/1798711200000-EntityRelationships';
import { EntityRelationshipsCatalogue1798724800000 } from '../migrations/1798724800000-EntityRelationshipsCatalogue';
import builderDao from './data/builder-dao-members-2026-12-28.json';
import catalogue from './data/entity-relationships-2026-12-31.json';
import orionFund from './data/orion-fund-2026-12-29.json';
import primeGrantees from './data/prime-grantees-2026-12-27.json';
import { isolated } from './entity-network.fixture';
import {
  seedEntityCatalogueWith,
  validateEntityCatalogue,
} from './entity-registry.seed';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('the relationships catalogue (PostgreSQL)', () => {
  const schema = `relationships_${randomUUID().replaceAll('-', '')}`;
  const migration = new EntityRelationshipsCatalogue1798724800000();
  const listed = validateEntityCatalogue(catalogue).entities.flatMap(
    ({ id, relationships = [] }) =>
      relationships.map((r) => `${id} ${r.kind} ${r.of}`),
  );
  let admin: DataSource;
  let db: DataSource;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async (m) => {
      for (const earlier of [
        FundingGroups1796175000000,
        EntityRegistry1796400000000,
        EntityMerges1796425500000,
        EntityTieRoles1797001008000,
        EntityCatalogueV31797001111000,
        EntityRelationships1798711200000,
      ])
        await new earlier().up(m.queryRunner);
      for (const file of [primeGrantees, builderDao, orionFund])
        await seedEntityCatalogueWith(m, file);
    });
  }, 30_000);
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('adds every relationship to the entities on record, creates none, and can run again', () =>
    isolated(db, async (m) => {
      const entities = () =>
        m.query<object[]>('SELECT id FROM entities ORDER BY id');
      const stored = async () =>
        (
          await m.query<{ link: string }[]>(
            `SELECT entity_id||' '||kind||' '||of_entity_id AS link FROM entity_relationships`,
          )
        ).map((r) => r.link);
      const before = await entities();

      await migration.up(m.queryRunner);
      expect((await stored()).sort()).toEqual([...listed].sort());
      expect(await entities()).toEqual(before);

      await m.query(
        `DELETE FROM entity_relationships WHERE entity_id='ent_utxo_ag' AND kind='parent'`,
      );
      await migration.down(m.queryRunner);
      expect(await stored()).toHaveLength(listed.length - 1);
      await migration.up(m.queryRunner);
      expect(await stored()).toHaveLength(listed.length);
    }));
});
