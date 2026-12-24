import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';

/** #838: DRep IDs that organisations already in the catalogue publish themselves. */
export class EntityDRepCatalogue1798200839000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/drep-links-2026-12-24.json',
      { with: { type: 'json' } }
    );
    await seedEntityCatalogueWith(q.manager, catalogue);
  }

  down(): Promise<void> {
    // A reviewer may have changed the links since; removing one needs a reviewed decision.
    return Promise.resolve();
  }
}
