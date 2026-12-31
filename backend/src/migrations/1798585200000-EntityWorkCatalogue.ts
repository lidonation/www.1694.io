import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';

// A pinned record of one search. A later search needs a new dated file and a migration.
async function catalogue() {
  const { default: file } = await import(
    '../entity-registry/data/entity-work-2026-12-30.json',
    { with: { type: 'json' } }
  );
  return file;
}

/** #893: the code and leaderboard apps found for every entity, or that none was found. */
export class EntityWorkCatalogue1798585200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await seedEntityCatalogueWith(q.manager, await catalogue());
  }

  /** The records stay, as after every catalogue. Forgetting the import lets `up` add what is missing. */
  async down(q: QueryRunner): Promise<void> {
    const { version } = await catalogue();
    await q.query('DELETE FROM entity_imports WHERE version=$1', [version]);
  }
}
